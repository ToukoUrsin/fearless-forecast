package gg.fearlessforecast.draftlint

import com.intellij.codeInsight.intention.IntentionAction
import com.intellij.codeInsight.intention.PriorityAction
import com.intellij.codeInspection.ProblemHighlightType
import com.intellij.lang.annotation.AnnotationHolder
import com.intellij.lang.annotation.ExternalAnnotator
import com.intellij.lang.annotation.HighlightSeverity
import com.intellij.openapi.diagnostic.thisLogger
import com.intellij.openapi.editor.HighlighterColors
import com.intellij.openapi.editor.Editor
import com.intellij.openapi.progress.ProcessCanceledException
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.TextRange
import com.intellij.psi.PsiDocumentManager
import com.intellij.psi.PsiFile
import java.util.concurrent.ExecutionException

/** Performs service calls after collection has left the read action, then applies the results to the editor. */
class DraftLintAnnotator : ExternalAnnotator<DraftLintAnnotator.LintInput, DraftLintAnnotator.LintOutcome>() {
    override fun collectInformation(file: PsiFile, editor: Editor, hasErrors: Boolean): LintInput? {
        if (file !is DraftFile || file.textLength == 0) return null
        return LintInput(file.text)
    }

    override fun doAnnotate(collectedInfo: LintInput): LintOutcome {
        val service = DraftLintService.getInstance()
        val series = seriesId(collectedInfo.text)
        if (series.isNotEmpty()) service.prefetchSeriesFacts(series)
        val request = service.lintAsync(collectedInfo.text)
        return try {
            LintOutcome(request.get() as LintResponse)
        } catch (interrupted: InterruptedException) {
            request.cancel(true)
            Thread.currentThread().interrupt()
            throw ProcessCanceledException(interrupted)
        } catch (cancelled: ProcessCanceledException) {
            throw cancelled
        } catch (failure: Exception) {
            val cause = (failure as? ExecutionException)?.cause ?: failure
            if (cause is ProcessCanceledException) throw cause
            thisLogger().info("Draft Linter service unreachable", cause)
            LintOutcome(unreachable = true)
        }
    }

    override fun apply(file: PsiFile, annotationResult: LintOutcome?, holder: AnnotationHolder) {
        if (file !is DraftFile || annotationResult == null) return
        if (annotationResult.unreachable) {
            val range = nonEmpty(TextRange(0, firstLineLength(file.text)), file.textLength)
            annotate(holder, HighlightSeverity.WEAK_WARNING, UNREACHABLE, range)
            return
        }
        for (diagnostic in annotationResult.response?.diagnostics.orEmpty()) {
            val range = nonEmpty(diagnosticRange(file.text, diagnostic), file.textLength)
            annotate(holder, highlightType(diagnostic.severity), diagnostic.message, range, diagnostic.fixes)
        }
    }

    override fun getPairedBatchInspectionShortName(): String = "DraftLint"

    private fun seriesId(text: String): String = SERIES_HEADER.find(text)?.groupValues?.get(1).orEmpty()

    data class LintInput(val text: String)

    data class LintOutcome(val response: LintResponse? = null, val unreachable: Boolean = false)

    /** Replaces the annotated line, keeping engine order ahead of alphabetical intention sorting. */
    private class ReplaceLineFix(private val fix: LintFix, private val engineIndex: Int) : IntentionAction, PriorityAction {
        override fun getText(): String = fix.label

        override fun getFamilyName(): String = "Apply Draft Linter fix"

        override fun isAvailable(project: Project, editor: Editor, file: PsiFile): Boolean = file.isValid && editor.document.textLength > 0

        override fun invoke(project: Project, editor: Editor, file: PsiFile) {
            val document = editor.document
            val offset = editor.caretModel.offset.coerceIn(0, document.textLength - 1)
            val line = document.getLineNumber(offset)
            document.replaceString(document.getLineStartOffset(line), document.getLineEndOffset(line), fix.replacement)
            PsiDocumentManager.getInstance(project).commitDocument(document)
        }

        override fun startInWriteAction(): Boolean = true

        override fun getPriority(): PriorityAction.Priority = when (engineIndex) {
            0 -> PriorityAction.Priority.TOP
            1 -> PriorityAction.Priority.HIGH
            2 -> PriorityAction.Priority.NORMAL
            3 -> PriorityAction.Priority.LOW
            else -> PriorityAction.Priority.BOTTOM
        }
    }

    private fun diagnosticRange(text: String, diagnostic: LintDiagnostic): TextRange {
        val lineStart = lineStartOffset(text, diagnostic.line)
        val lineEnd = text.indexOf('\n', lineStart).let { if (it < 0) text.length else it }
        val start = (lineStart + diagnostic.col - 1).coerceIn(lineStart, lineEnd)
        val end = (start + diagnostic.len).coerceIn(start, lineEnd)
        return if (end > start) TextRange(start, end) else TextRange(lineStart, lineEnd)
    }

    private fun nonEmpty(range: TextRange, textLength: Int): TextRange {
        if (!range.isEmpty) return range
        val start = range.startOffset.coerceAtMost(textLength - 1)
        return TextRange(start, start + 1)
    }

    private fun lineStartOffset(text: String, line: Int): Int {
        var offset = 0
        repeat((line - 1).coerceAtLeast(0)) {
            val next = text.indexOf('\n', offset)
            if (next < 0) return offset
            offset = next + 1
        }
        return offset
    }

    private fun firstLineLength(text: String): Int = text.indexOf('\n').let { if (it < 0) text.length else it }

    private fun highlightType(severity: String): HighlightSeverity = when (severity) {
        "error" -> HighlightSeverity.ERROR
        "warning" -> HighlightSeverity.WARNING
        else -> HighlightSeverity.INFORMATION
    }

    private fun annotate(
        holder: AnnotationHolder,
        severity: HighlightSeverity,
        message: String,
        range: TextRange,
        fixes: List<LintFix> = emptyList(),
    ) {
        val builder = holder.newAnnotation(severity, message).range(range)
        // Info notes (FORECAST_BAN, META_BAN, PRESSURE_BAN, ...) draw nothing in the text: a tooltip and their fixes only.
        if (severity == HighlightSeverity.INFORMATION) {
            builder.highlightType(ProblemHighlightType.INFORMATION).textAttributes(HighlighterColors.NO_HIGHLIGHTING)
        }
        fixes.forEachIndexed { index, fix -> builder.withFix(ReplaceLineFix(fix, index)) }
        builder.create()
    }

    private companion object {
        const val UNREACHABLE = "Draft Linter service unreachable"
        val SERIES_HEADER = Regex("(?m)^\\s*series\\s+(\\S+)")
    }
}