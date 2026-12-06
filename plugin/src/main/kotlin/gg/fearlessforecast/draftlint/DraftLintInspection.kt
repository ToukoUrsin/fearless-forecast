package gg.fearlessforecast.draftlint

import com.intellij.codeInspection.LocalInspectionTool
import com.intellij.codeInspection.LocalQuickFix
import com.intellij.codeInspection.ProblemDescriptor
import com.intellij.codeInspection.ProblemHighlightType
import com.intellij.codeInspection.ProblemsHolder
import com.intellij.openapi.diagnostic.thisLogger
import com.intellij.openapi.progress.ProcessCanceledException
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.TextRange
import com.intellij.psi.PsiDocumentManager
import com.intellij.psi.PsiElement
import com.intellij.psi.PsiElementVisitor
import com.intellij.psi.PsiFile
import com.intellij.psi.util.PsiTreeUtil

/** Sends the whole plan to the shared engine and shows its diagnostics; the service, not the plugin, knows the series. */
class DraftLintInspection : LocalInspectionTool() {
    override fun buildVisitor(holder: ProblemsHolder, isOnTheFly: Boolean): PsiElementVisitor = object : PsiElementVisitor() {
        override fun visitFile(file: PsiFile) {
            if (file is DraftFile && file.textLength > 0) inspect(file, holder)
        }
    }

    private fun inspect(file: DraftFile, holder: ProblemsHolder) {
        val response = try {
            DraftLintService.getInstance().lint(file.text)
        } catch (cancelled: ProcessCanceledException) {
            throw cancelled
        } catch (failure: Exception) {
            thisLogger().info("Draft Linter service unreachable", failure)
            val firstLine = nonEmpty(TextRange(0, firstLineLength(file.text)), file.textLength)
            registerAt(holder, file, firstLine, UNREACHABLE, ProblemHighlightType.WEAK_WARNING)
            return
        }
        for (diagnostic in response.diagnostics) {
            registerAt(
                holder,
                file,
                nonEmpty(diagnosticRange(file.text, diagnostic), file.textLength),
                diagnostic.message,
                highlightType(diagnostic.severity),
                diagnostic.fixes.map(::ReplaceLineFix),
            )
        }
    }

    private fun registerAt(
        holder: ProblemsHolder,
        file: PsiFile,
        range: TextRange,
        message: String,
        type: ProblemHighlightType,
        fixes: List<LocalQuickFix> = emptyList(),
    ) {
        val element = coveringElement(file, range)
        val inElement = range.shiftLeft(element.textRange.startOffset)
        holder.registerProblem(element, message, type, inElement, *fixes.toTypedArray())
    }

    private fun coveringElement(file: PsiFile, range: TextRange): PsiElement {
        val first = file.findElementAt(range.startOffset) ?: return file
        val last = file.findElementAt((range.endOffset - 1).coerceAtLeast(range.startOffset)) ?: return first
        return PsiTreeUtil.findCommonParent(first, last) ?: file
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

    private fun highlightType(severity: String): ProblemHighlightType = when (severity) {
        "error" -> ProblemHighlightType.ERROR
        "warning" -> ProblemHighlightType.WARNING
        else -> ProblemHighlightType.WEAK_WARNING
    }

    /** Replaces the whole plan line with the engine's suggestion, as the web board does. */
    private class ReplaceLineFix(private val fix: LintFix) : LocalQuickFix {
        override fun getName(): String = fix.label

        override fun getFamilyName(): String = "Apply Draft Linter fix"

        override fun applyFix(project: Project, descriptor: ProblemDescriptor) {
            val element = descriptor.psiElement ?: return
            val document = element.containingFile.viewProvider.document ?: return
            val line = document.getLineNumber(element.textRange.startOffset + descriptor.textRangeInElement.startOffset)
            document.replaceString(document.getLineStartOffset(line), document.getLineEndOffset(line), fix.replacement)
            PsiDocumentManager.getInstance(project).commitDocument(document)
        }
    }

    private companion object {
        const val UNREACHABLE = "Draft Linter service unreachable"
    }
}
