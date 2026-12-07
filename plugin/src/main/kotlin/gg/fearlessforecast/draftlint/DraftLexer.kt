package gg.fearlessforecast.draftlint

import com.intellij.lexer.LexerBase
import com.intellij.psi.tree.IElementType

class DraftLexer : LexerBase() {
    private var buffer: CharSequence = ""
    private var bufferEnd = 0
    private var tokenStart = 0
    private var tokenEnd = 0
    private var tokenType: IElementType? = null
    private var tokenState = LINE_START
    private var firstWord = true
    private var numberExpected = false
    private var championExpected = false

    override fun start(buffer: CharSequence, startOffset: Int, endOffset: Int, initialState: Int) {
        this.buffer = buffer
        bufferEnd = endOffset
        tokenStart = startOffset
        tokenEnd = startOffset
        firstWord = initialState == LINE_START
        numberExpected = false
        championExpected = false
        locateToken()
    }

    override fun getState(): Int = tokenState
    override fun getTokenType(): IElementType? = tokenType
    override fun getTokenStart(): Int = tokenStart
    override fun getTokenEnd(): Int = tokenEnd
    override fun getBufferSequence(): CharSequence = buffer
    override fun getBufferEnd(): Int = bufferEnd

    override fun advance() {
        tokenStart = tokenEnd
        locateToken()
    }

    private fun locateToken() {
        if (tokenStart >= bufferEnd) {
            tokenType = null
            tokenEnd = tokenStart
            return
        }
        tokenState = if (firstWord) LINE_START else IN_LINE
        val char = buffer[tokenStart]
        when {
            char == '\r' || char == '\n' -> readEndOfLine()
            char.isWhitespace() -> readWhitespace()
            char == '#' -> readComment()
            championExpected -> readChampion()
            firstWord -> readFirstWord()
            numberExpected && char.isDigit() -> readNumber()
            char == ':' -> {
                tokenEnd = tokenStart + 1
                tokenType = DraftTokenTypes.COLON
                championExpected = true
            }
            char.isLetterOrDigit() || char == '_' -> readIdentifier()
            else -> {
                tokenEnd = tokenStart + 1
                tokenType = DraftTokenTypes.BAD_CHARACTER
            }
        }
    }

    private fun readEndOfLine() {
        tokenEnd = tokenStart + 1
        if (buffer[tokenStart] == '\r' && tokenEnd < bufferEnd && buffer[tokenEnd] == '\n') tokenEnd++
        tokenType = DraftTokenTypes.EOL
        firstWord = true
        numberExpected = false
        championExpected = false
    }

    private fun readWhitespace() {
        tokenEnd = tokenStart + 1
        while (tokenEnd < bufferEnd && buffer[tokenEnd].isWhitespace() && buffer[tokenEnd] != '\r' && buffer[tokenEnd] != '\n') {
            tokenEnd++
        }
        tokenType = DraftTokenTypes.WHITE_SPACE
    }

    private fun readComment() {
        tokenEnd = tokenStart + 1
        while (tokenEnd < bufferEnd && buffer[tokenEnd] != '\r' && buffer[tokenEnd] != '\n') tokenEnd++
        tokenType = DraftTokenTypes.COMMENT
    }

    private fun readFirstWord() {
        val end = scanWord(tokenStart)
        val word = buffer.subSequence(tokenStart, end).toString().lowercase()
        firstWord = false
        tokenEnd = end
        tokenType = when (word) {
            "series" -> DraftTokenTypes.SERIES.also { numberExpected = true }
            "game" -> DraftTokenTypes.GAME.also { numberExpected = true }
            "top", "jungle", "mid", "bot", "support" -> DraftTokenTypes.ROLE
            "ban", "bans" -> DraftTokenTypes.BANS
            "pool" -> DraftTokenTypes.POOL
            else -> DraftTokenTypes.IDENT
        }
    }

    private fun readNumber() {
        tokenEnd = tokenStart + 1
        while (tokenEnd < bufferEnd && buffer[tokenEnd].isDigit()) tokenEnd++
        tokenType = DraftTokenTypes.NUMBER
        numberExpected = false
    }

    private fun readIdentifier() {
        tokenEnd = scanWord(tokenStart)
        tokenType = DraftTokenTypes.IDENT
    }

    private fun readChampion() {
        var end = tokenStart
        while (end < bufferEnd && buffer[end] != '#' && buffer[end] != '\r' && buffer[end] != '\n') end++
        while (end > tokenStart && buffer[end - 1].isWhitespace()) end--
        if (end == tokenStart) {
            championExpected = false
            readWhitespace()
            return
        }
        tokenEnd = end
        tokenType = DraftTokenTypes.CHAMPION
        championExpected = false
    }

    private fun scanWord(start: Int): Int {
        var end = start
        while (end < bufferEnd && (buffer[end].isLetterOrDigit() || buffer[end] == '_' || buffer[end] == '-')) end++
        return end.coerceAtLeast(start + 1)
    }

    private companion object {
        const val LINE_START = 0
        const val IN_LINE = 1
    }
}