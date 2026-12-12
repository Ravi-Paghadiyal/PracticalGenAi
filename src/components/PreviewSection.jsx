import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Eye,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { calculateOutputSpace } from '../shared/outputSpace'

function getCodeRows(code) {
  const lineCount = code ? code.split('\n').length : 0
  return Math.min(Math.max(lineCount + 1, 6), 18)
}

function PreviewSection({
  practicals,
  currentIndex,
  onChangeIndex,
  headerDetails,
  language,
  isGenerating,
  generationStatus,
  totalExtractedCount,
  remainingCount,
  hasReferenceContext,
  isRateLimitHit,
  regeneratingId,
  isExporting,
  onUpdatePractical,
  onDeletePractical,
  onRegeneratePractical,
  onResumeGeneration,
  onRestartFromBeginning,
  onDismissResume,
  onOpenSettings,
  onClearAll,
  onAddPractical,
  onDownloadDocx,
}) {
  const [isJumpOpen, setIsJumpOpen] = useState(false)
  const [copiedId, setCopiedId] = useState(null)
  const jumpMenuRef = useRef(null)
  const copyTimeoutRef = useRef(null)

  const hasPracticals = practicals.length > 0
  const isAnyRegenerating = Boolean(regeneratingId)
  const canDownload = hasPracticals && !isExporting && !isAnyRegenerating

  const safeIndex = hasPracticals
    ? Math.min(Math.max(currentIndex, 0), practicals.length - 1)
    : 0
  const currentItem = hasPracticals ? practicals[safeIndex] : null
  const isCardRegenerating = Boolean(
    currentItem && regeneratingId === currentItem.id,
  )
  const isCopied = Boolean(currentItem && copiedId === currentItem.id)

  const isFirst = safeIndex <= 0
  const isLast = safeIndex >= practicals.length - 1
  const outputSpacePreview = currentItem
    ? calculateOutputSpace(language, currentItem.code).previewText
    : ''

  useEffect(() => {
    if (!isJumpOpen) return undefined

    const handlePointerDown = (e) => {
      if (jumpMenuRef.current && !jumpMenuRef.current.contains(e.target)) {
        setIsJumpOpen(false)
      }
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsJumpOpen(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isJumpOpen])

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current)
      }
    }
  }, [])

  const handlePrevious = () => {
    if (!isFirst) {
      setIsJumpOpen(false)
      onChangeIndex(safeIndex - 1)
    }
  }

  const handleNext = () => {
    if (!isLast) {
      setIsJumpOpen(false)
      onChangeIndex(safeIndex + 1)
    }
  }

  const handleCopyCode = async () => {
    if (!currentItem || isCardRegenerating) return
    const textToCopy = currentItem.code ?? ''

    try {
      await navigator.clipboard.writeText(textToCopy)
      setCopiedId(currentItem.id)
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current)
      }
      copyTimeoutRef.current = setTimeout(() => {
        setCopiedId(null)
      }, 2000)
    } catch {
      // Ignore clipboard write errors in restricted contexts
    }
  }

  return (
    <section
      aria-labelledby="preview-section-heading"
      className="lg:col-span-7 bg-white border-2 border-black shadow-[6px_6px_0px_0px_#000]"
    >
      {/* Panel Header */}
      <div className="px-5 py-3 bg-[#A5F3FC] border-b-2 border-black flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2.5">
          <Eye className="h-4 w-4 text-black" strokeWidth={2.5} />
          <h2
            id="preview-section-heading"
            className="text-sm font-black uppercase tracking-wider text-black"
          >
            Preview &amp; Export
          </h2>
          {hasPracticals && (
            <span className="inline-flex items-center border-2 border-black bg-white px-2 py-0.5 font-mono text-[11px] font-bold uppercase text-black">
              {practicals.length} Total
            </span>
          )}
          {(hasPracticals || remainingCount > 0) && (
            <button
              type="button"
              disabled={isGenerating || isExporting || isAnyRegenerating}
              onClick={onClearAll}
              className="inline-flex items-center gap-1 border-2 border-black bg-white hover:bg-[#FF6B6B] px-2 py-0.5 font-mono text-[11px] font-bold uppercase text-black shadow-[2px_2px_0px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:border-neutral-400 disabled:bg-neutral-200 disabled:text-neutral-500 disabled:shadow-none disabled:cursor-not-allowed transition-all cursor-pointer"
            >
              <Trash2 className="h-3 w-3" strokeWidth={2.5} />
              <span>Clear All</span>
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={!canDownload}
          onClick={onDownloadDocx}
          className={`inline-flex items-center gap-1.5 border-2 px-3.5 py-1.5 text-xs font-black uppercase tracking-wide transition-all ${
            canDownload
              ? 'border-black bg-[#BEF264] hover:bg-[#A3E635] text-black shadow-[3px_3px_0px_0px_#000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none cursor-pointer'
              : 'border-neutral-400 bg-neutral-200 text-neutral-500 cursor-not-allowed'
          }`}
        >
          {isExporting ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2.5} />
              <span>Exporting...</span>
            </>
          ) : (
            <>
              <Download className="h-3.5 w-3.5" strokeWidth={2.5} />
              <span>Download .docx File</span>
            </>
          )}
        </button>
      </div>

      {/* Panel Body */}
      <div className="p-5 sm:p-6">
        {isGenerating && !hasPracticals ? (
          <div className="border-2 border-dashed border-black bg-[#FFFDF7] p-6 sm:p-8 min-h-[460px] flex flex-col items-center justify-center text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center border-2 border-black bg-[#FFE600] shadow-[3px_3px_0px_0px_#000]">
              <Loader2
                className="h-6 w-6 animate-spin text-black"
                strokeWidth={2.5}
              />
            </div>
            <h3 className="text-sm font-black uppercase tracking-wide text-black">
              {generationStatus ||
                `Generating ${language === 'Auto-Detected' ? '' : `${language} `}Practical Code...`}
            </h3>
            <p className="mt-1.5 max-w-xs text-xs font-medium leading-relaxed text-neutral-700">
              Extracting all questions and generating full multi-line solutions
              in batches.
            </p>
          </div>
        ) : hasPracticals && currentItem ? (
          <div className="space-y-4">
            {isGenerating && (
              <div className="border-2 border-black bg-[#FFE600] px-3.5 py-2 flex items-center gap-2 font-mono text-xs font-black uppercase text-black shadow-[3px_3px_0px_0px_#000]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2.5} />
                <span>{generationStatus || 'Generating code...'}</span>
              </div>
            )}

            {hasReferenceContext && (
              <div className="flex items-center">
                <span className="inline-flex items-center gap-1.5 border-2 border-black bg-[#BEF264] px-2.5 py-1 font-mono text-[11px] font-black uppercase text-black shadow-[2px_2px_0px_0px_#000]">
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                  <span>Reference Table Schemas Locked</span>
                </span>
              </div>
            )}

            {!isGenerating && remainingCount > 0 && (
              <div
                role="alert"
                className={`border-2 border-black px-4 py-3 space-y-2.5 shadow-[3px_3px_0px_0px_#000] ${
                  isRateLimitHit ? 'bg-[#FECACA]' : 'bg-[#FFF9DB]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 text-xs font-bold text-black">
                    <AlertCircle
                      className="h-4 w-4 shrink-0 mt-0.5"
                      strokeWidth={2.5}
                    />
                    <p className="leading-relaxed">
                      {isRateLimitHit
                        ? `API limit reached at ${practicals.length} / ${totalExtractedCount}. Change your API key to continue from #${practicals.length + 1}.`
                        : `${practicals.length} / ${totalExtractedCount} completed (${remainingCount} remaining).`}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={onDismissResume}
                    aria-label="Dismiss remaining queue"
                    title="Dismiss remaining questions"
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center border-2 border-black bg-white hover:bg-[#FF6B6B] text-black transition-colors cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={2.5} />
                  </button>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {isRateLimitHit && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="inline-flex items-center gap-1.5 border-2 border-black bg-[#FFE600] hover:bg-[#FFD000] px-3 py-1.5 font-mono text-xs font-black uppercase text-black shadow-[2px_2px_0px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                    >
                      <KeyRound className="h-3.5 w-3.5" strokeWidth={2.5} />
                      <span>Change API Key</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onResumeGeneration}
                    className="inline-flex items-center gap-1.5 border-2 border-black bg-[#BEF264] hover:bg-[#A3E635] px-3 py-1.5 font-mono text-xs font-black uppercase text-black shadow-[2px_2px_0px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" strokeWidth={2.5} />
                    <span>Resume from #{practicals.length + 1}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onRestartFromBeginning}
                    className="inline-flex items-center gap-1 border-2 border-black bg-white hover:bg-[#F4F4F0] px-2.5 py-1.5 font-mono text-[11px] font-bold uppercase text-black transition-colors cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" strokeWidth={2.5} />
                    <span>Restart from #1</span>
                  </button>
                </div>
              </div>
            )}

            {/* Optional Header Summary */}
            {(headerDetails.subjectName ||
              headerDetails.studentName ||
              headerDetails.rollNumber) && (
              <div className="border-2 border-black bg-[#FFF9DB] px-4 py-3 text-xs text-black flex flex-wrap gap-x-6 gap-y-1.5 shadow-[3px_3px_0px_0px_#000]">
                {headerDetails.subjectName && (
                  <div>
                    <span className="font-mono font-bold uppercase">
                      Subject:
                    </span>{' '}
                    <span className="font-bold">
                      {headerDetails.subjectName}
                    </span>
                  </div>
                )}
                {headerDetails.studentName && (
                  <div>
                    <span className="font-mono font-bold uppercase">
                      Student:
                    </span>{' '}
                    <span className="font-bold">
                      {headerDetails.studentName}
                    </span>
                  </div>
                )}
                {headerDetails.rollNumber && (
                  <div>
                    <span className="font-mono font-bold uppercase">
                      Roll / Enrollment:
                    </span>{' '}
                    <span className="font-bold">
                      {headerDetails.rollNumber}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Pagination Bar */}
            <nav
              aria-label="Practical pagination"
              className="border-2 border-black bg-[#F4F4F0] px-3 py-2.5 flex items-center justify-between gap-2 flex-wrap shadow-[3px_3px_0px_0px_#000]"
            >
              <button
                type="button"
                disabled={isFirst}
                onClick={handlePrevious}
                className={`inline-flex items-center gap-1 border-2 px-3 py-1.5 font-mono text-xs font-bold uppercase transition-all ${
                  isFirst
                    ? 'border-neutral-400 bg-neutral-200 text-neutral-500 cursor-not-allowed'
                    : 'border-black bg-white hover:bg-[#FFE600] text-black shadow-[2px_2px_0px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none cursor-pointer'
                }`}
              >
                <ChevronLeft className="h-3.5 w-3.5" strokeWidth={2.5} />
                <span>Previous</span>
              </button>

              <div className="flex items-center gap-2">
                <span className="border-2 border-black bg-[#FFE600] px-2.5 py-1 font-mono text-xs font-black uppercase text-black">
                  Practical {safeIndex + 1} of {practicals.length}
                </span>

                {practicals.length > 1 && (
                  <div ref={jumpMenuRef} className="relative">
                    <button
                      type="button"
                      aria-label="Jump to practical"
                      aria-expanded={isJumpOpen}
                      aria-haspopup="listbox"
                      onClick={() => setIsJumpOpen((prev) => !prev)}
                      className={`inline-flex items-center gap-1 border-2 border-black px-2.5 py-1 font-mono text-xs font-bold text-black shadow-[2px_2px_0px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer ${
                        isJumpOpen
                          ? 'bg-[#A5F3FC]'
                          : 'bg-white hover:bg-[#A5F3FC]'
                      }`}
                    >
                      <span>#{currentItem.number || safeIndex + 1}</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${
                          isJumpOpen ? 'rotate-180' : ''
                        }`}
                        strokeWidth={2.5}
                      />
                    </button>

                    {isJumpOpen && (
                      <div
                        role="listbox"
                        aria-label="Practical numbers"
                        className="absolute right-0 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 top-full mt-2 z-30 w-56 sm:w-60 max-w-[calc(100vw-2rem)] border-2 border-black bg-white p-2.5 shadow-[4px_4px_0px_0px_#000]"
                      >
                        <div className="mb-2 flex items-center justify-between border-b border-black pb-1.5">
                          <span className="font-mono text-[10px] font-black uppercase tracking-wider text-black">
                            Jump to Practical
                          </span>
                          <span className="font-mono text-[10px] font-bold text-neutral-600">
                            {practicals.length} total
                          </span>
                        </div>
                        <div className="grid grid-cols-5 gap-1.5 max-h-48 overflow-y-auto pr-0.5">
                          {practicals.map((p, idx) => {
                            const isActive = idx === safeIndex
                            return (
                              <button
                                key={p.id}
                                type="button"
                                role="option"
                                aria-selected={isActive}
                                onClick={() => {
                                  onChangeIndex(idx)
                                  setIsJumpOpen(false)
                                }}
                                className={`border-2 border-black py-1.5 font-mono text-xs transition-all cursor-pointer ${
                                  isActive
                                    ? 'bg-[#FFE600] font-black text-black shadow-[2px_2px_0px_0px_#000]'
                                    : 'bg-[#F4F4F0] hover:bg-[#A5F3FC] font-bold text-black'
                                }`}
                              >
                                #{p.number || idx + 1}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={isLast}
                onClick={handleNext}
                className={`inline-flex items-center gap-1 border-2 px-3 py-1.5 font-mono text-xs font-bold uppercase transition-all ${
                  isLast
                    ? 'border-neutral-400 bg-neutral-200 text-neutral-500 cursor-not-allowed'
                    : 'border-black bg-white hover:bg-[#FFE600] text-black shadow-[2px_2px_0px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none cursor-pointer'
                }`}
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={2.5} />
              </button>
            </nav>

            {/* Single Active Practical Card */}
            <article
              key={currentItem.id}
              className="border-2 border-black bg-white shadow-[4px_4px_0px_0px_#000]"
            >
              {/* Card Header: Practical Number, Regenerate & Delete */}
              <div className="px-4 py-2.5 border-b-2 border-black bg-[#F4F4F0] flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor={`practical-num-${currentItem.id}`}
                    className="font-mono text-xs font-bold uppercase text-black"
                  >
                    Practical #
                  </label>
                  <input
                    id={`practical-num-${currentItem.id}`}
                    type="number"
                    min="1"
                    disabled={isCardRegenerating}
                    value={currentItem.number}
                    onChange={(e) => {
                      const val = e.target.value
                      onUpdatePractical(
                        currentItem.id,
                        'number',
                        val === '' ? '' : Number(val),
                      )
                    }}
                    aria-label={`Practical number for item ${safeIndex + 1}`}
                    className="w-16 border-2 border-black bg-white px-2 py-1 font-mono text-xs font-bold text-black focus:bg-[#FFFDF0] focus:outline-none focus:shadow-[2px_2px_0px_0px_#000] disabled:bg-neutral-100"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isGenerating || isAnyRegenerating}
                    onClick={() => onRegeneratePractical(currentItem.id)}
                    aria-label={`Regenerate practical ${currentItem.number || safeIndex + 1}`}
                    className="inline-flex items-center gap-1 border-2 border-black bg-white hover:bg-[#A5F3FC] px-2.5 py-1 font-mono text-xs font-bold uppercase text-black shadow-[2px_2px_0px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:border-neutral-400 disabled:bg-neutral-200 disabled:text-neutral-500 disabled:shadow-none disabled:cursor-not-allowed transition-all cursor-pointer"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isCardRegenerating ? 'animate-spin' : ''}`}
                      strokeWidth={2.5}
                    />
                    <span>
                      {isCardRegenerating ? 'Regenerating...' : 'Regenerate'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isCardRegenerating}
                    onClick={() => onDeletePractical(currentItem.id)}
                    aria-label={`Delete practical ${currentItem.number || safeIndex + 1}`}
                    className="inline-flex items-center gap-1 border-2 border-black bg-white hover:bg-[#FF6B6B] px-2.5 py-1 font-mono text-xs font-bold uppercase text-black shadow-[2px_2px_0px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:border-neutral-400 disabled:bg-neutral-200 disabled:text-neutral-500 disabled:shadow-none disabled:cursor-not-allowed transition-all cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={2.5} />
                    <span>Delete</span>
                  </button>
                </div>
              </div>

              <div className="p-4 space-y-4">
                {/* 1. Editable Question Title */}
                <div>
                  <label
                    htmlFor={`practical-question-${currentItem.id}`}
                    className="block font-mono text-[11px] font-bold uppercase tracking-wider text-black mb-1.5"
                  >
                    Question
                  </label>
                  <textarea
                    id={`practical-question-${currentItem.id}`}
                    rows={2}
                    disabled={isCardRegenerating}
                    value={currentItem.question}
                    onChange={(e) =>
                      onUpdatePractical(
                        currentItem.id,
                        'question',
                        e.target.value,
                      )
                    }
                    placeholder="Enter practical question..."
                    className="w-full border-2 border-black bg-white px-3 py-2 text-sm font-bold leading-relaxed text-black placeholder:text-neutral-400 focus:bg-[#FFFDF0] focus:outline-none focus:shadow-[3px_3px_0px_0px_#000] disabled:bg-neutral-100 transition-shadow resize-y"
                  />
                </div>

                {/* 2. Editable Code Block */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label
                      htmlFor={`practical-code-${currentItem.id}`}
                      className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-black"
                    >
                      <Code2 className="h-3.5 w-3.5" strokeWidth={2.5} />
                      <span>Code</span>
                    </label>

                    <div className="flex items-center gap-2">
                      <span className="border-2 border-black bg-[#FFE600] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-black">
                        {language}
                      </span>

                      <button
                        type="button"
                        disabled={isCardRegenerating}
                        onClick={handleCopyCode}
                        aria-label="Copy practical code"
                        className={`inline-flex items-center gap-1 border-2 border-black px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase text-black shadow-[2px_2px_0px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer ${
                          isCopied
                            ? 'bg-[#BEF264]'
                            : 'bg-white hover:bg-[#A5F3FC]'
                        }`}
                      >
                        {isCopied ? (
                          <>
                            <Check className="h-3 w-3" strokeWidth={2.5} />
                            <span>Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" strokeWidth={2.5} />
                            <span>Copy Code</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {isCardRegenerating ? (
                    <div className="w-full border-2 border-black bg-[#FFFDF5] px-4 py-10 min-h-[160px] flex flex-col items-center justify-center text-center gap-2.5">
                      <Loader2
                        className="h-6 w-6 animate-spin text-black"
                        strokeWidth={2.5}
                      />
                      <p className="font-mono text-xs font-black uppercase text-black">
                        Regenerating code for Practical{' '}
                        {currentItem.number || safeIndex + 1}...
                      </p>
                    </div>
                  ) : (
                    <textarea
                      id={`practical-code-${currentItem.id}`}
                      rows={getCodeRows(currentItem.code)}
                      spellCheck={false}
                      wrap="off"
                      value={currentItem.code}
                      onChange={(e) =>
                        onUpdatePractical(
                          currentItem.id,
                          'code',
                          e.target.value,
                        )
                      }
                      placeholder="Write or paste code here..."
                      className="w-full border-2 border-black bg-[#FFFDF5] px-3.5 py-2.5 font-mono whitespace-pre overflow-x-auto text-xs sm:text-[13px] leading-relaxed text-black placeholder:text-neutral-400 focus:bg-white focus:outline-none focus:shadow-[3px_3px_0px_0px_#000] transition-shadow resize-y"
                    />
                  )}
                </div>

                {/* 4. Output Screenshot Placeholder Box */}
                <div className="border-2 border-dashed border-black bg-[#F4F4F0] px-4 py-5 flex flex-col items-center justify-center text-center gap-1.5">
                  <ImageIcon
                    className="h-4 w-4 text-neutral-700"
                    strokeWidth={2.5}
                  />
                  <p className="font-mono text-xs font-bold text-neutral-700">
                    {outputSpacePreview}
                  </p>
                </div>
              </div>
            </article>

            {/* 3. Add New Practical Manually Button */}
            <button
              type="button"
              disabled={isCardRegenerating}
              onClick={onAddPractical}
              className="w-full inline-flex items-center justify-center gap-2 border-2 border-black bg-white hover:bg-[#FFE600] px-4 py-3 text-xs font-black uppercase tracking-wider text-black shadow-[4px_4px_0px_0px_#000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-[2px_2px_0px_0px_#000] disabled:opacity-60 disabled:cursor-not-allowed transition-all cursor-pointer"
            >
              <Plus className="h-4 w-4" strokeWidth={2.5} />
              <span>Add New Practical Manually</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {hasReferenceContext && (
              <div className="flex items-center">
                <span className="inline-flex items-center gap-1.5 border-2 border-black bg-[#BEF264] px-2.5 py-1 font-mono text-[11px] font-black uppercase text-black shadow-[2px_2px_0px_0px_#000]">
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                  <span>Reference Table Schemas Locked</span>
                </span>
              </div>
            )}

            {remainingCount > 0 && (
              <div
                role="alert"
                className={`border-2 border-black px-4 py-3 space-y-2.5 shadow-[3px_3px_0px_0px_#000] ${
                  isRateLimitHit ? 'bg-[#FECACA]' : 'bg-[#FFF9DB]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 text-xs font-bold text-black">
                    <AlertCircle
                      className="h-4 w-4 shrink-0 mt-0.5"
                      strokeWidth={2.5}
                    />
                    <p className="leading-relaxed">
                      {isRateLimitHit
                        ? `API limit reached at 0 / ${totalExtractedCount}. Change your API key to continue from #1.`
                        : `${totalExtractedCount} extracted questions ready to generate.`}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={onDismissResume}
                    aria-label="Dismiss remaining queue"
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center border-2 border-black bg-white hover:bg-[#FF6B6B] text-black transition-colors cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={2.5} />
                  </button>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {isRateLimitHit && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="inline-flex items-center gap-1.5 border-2 border-black bg-[#FFE600] hover:bg-[#FFD000] px-3 py-1.5 font-mono text-xs font-black uppercase text-black shadow-[2px_2px_0px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                    >
                      <KeyRound className="h-3.5 w-3.5" strokeWidth={2.5} />
                      <span>Change API Key</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onResumeGeneration}
                    className="inline-flex items-center gap-1.5 border-2 border-black bg-[#BEF264] hover:bg-[#A3E635] px-3 py-1.5 font-mono text-xs font-black uppercase text-black shadow-[2px_2px_0px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" strokeWidth={2.5} />
                    <span>
                      {isRateLimitHit
                        ? 'Resume from #1'
                        : `Start Generating (${totalExtractedCount})`}
                    </span>
                  </button>
                </div>
              </div>
            )}

            <div className="border-2 border-dashed border-black bg-[#FFFDF7] p-6 sm:p-8 min-h-[460px] flex flex-col items-center justify-center text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center border-2 border-black bg-[#FFE600] text-black shadow-[3px_3px_0px_0px_#000]">
                <Sparkles className="h-5 w-5" strokeWidth={2.5} />
              </div>
              <h3 className="text-sm font-black uppercase tracking-wide text-black">
                No Practicals Generated Yet
              </h3>
              <p className="mt-1.5 max-w-sm text-xs font-medium leading-relaxed text-neutral-700">
                Generate practical solutions from your questions on the left, or
                add a practical card manually to get started.
              </p>

              <button
                type="button"
                onClick={onAddPractical}
                className="mt-5 inline-flex items-center gap-1.5 border-2 border-black bg-white hover:bg-[#FFE600] px-4 py-2.5 text-xs font-black uppercase tracking-wide text-black shadow-[3px_3px_0px_0px_#000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
                <span>Add New Practical Manually</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

export default PreviewSection
