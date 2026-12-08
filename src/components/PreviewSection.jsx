import {
  Code2,
  Download,
  Eye,
  Image as ImageIcon,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react'

function getCodeRows(code) {
  const lineCount = code ? code.split('\n').length : 0
  return Math.min(Math.max(lineCount + 1, 6), 18)
}

function PreviewSection({
  practicals,
  headerDetails,
  language,
  isGenerating,
  isExporting,
  onUpdatePractical,
  onDeletePractical,
  onAddPractical,
  onDownloadDocx,
}) {
  const hasPracticals = practicals.length > 0
  const canDownload = hasPracticals && !isGenerating && !isExporting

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
              {practicals.length}{' '}
              {practicals.length === 1 ? 'practical' : 'practicals'}
            </span>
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
        {isGenerating ? (
          <div className="border-2 border-dashed border-black bg-[#FFFDF7] p-6 sm:p-8 min-h-[460px] flex flex-col items-center justify-center text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center border-2 border-black bg-[#FFE600] shadow-[3px_3px_0px_0px_#000]">
              <Loader2
                className="h-6 w-6 animate-spin text-black"
                strokeWidth={2.5}
              />
            </div>
            <h3 className="text-sm font-black uppercase tracking-wide text-black">
              Generating{' '}
              {language === 'Auto-Detected' ? '' : `${language} `}Practical
              Code...
            </h3>
            <p className="mt-1.5 max-w-xs text-xs font-medium leading-relaxed text-neutral-700">
              Extracting questions and preparing clean lab-exam solutions.
            </p>
          </div>
        ) : hasPracticals ? (
          <div className="space-y-5">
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

            {/* Practical Cards */}
            {practicals.map((item, index) => (
              <article
                key={item.id}
                className="border-2 border-black bg-white shadow-[4px_4px_0px_0px_#000]"
              >
                {/* Card Header: Practical Number & Delete */}
                <div className="px-4 py-2.5 border-b-2 border-black bg-[#F4F4F0] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor={`practical-num-${item.id}`}
                      className="font-mono text-xs font-bold uppercase text-black"
                    >
                      Practical #
                    </label>
                    <input
                      id={`practical-num-${item.id}`}
                      type="number"
                      min="1"
                      value={item.number}
                      onChange={(e) => {
                        const val = e.target.value
                        onUpdatePractical(
                          item.id,
                          'number',
                          val === '' ? '' : Number(val),
                        )
                      }}
                      aria-label={`Practical number for item ${index + 1}`}
                      className="w-16 border-2 border-black bg-white px-2 py-1 font-mono text-xs font-bold text-black focus:bg-[#FFFDF0] focus:outline-none focus:shadow-[2px_2px_0px_0px_#000]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeletePractical(item.id)}
                    aria-label={`Delete practical ${item.number || index + 1}`}
                    className="inline-flex items-center gap-1 border-2 border-black bg-white hover:bg-[#FF6B6B] px-2.5 py-1 font-mono text-xs font-bold uppercase text-black shadow-[2px_2px_0px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={2.5} />
                    <span>Delete</span>
                  </button>
                </div>

                <div className="p-4 space-y-4">
                  {/* 1. Editable Question Title */}
                  <div>
                    <label
                      htmlFor={`practical-question-${item.id}`}
                      className="block font-mono text-[11px] font-bold uppercase tracking-wider text-black mb-1.5"
                    >
                      Question
                    </label>
                    <textarea
                      id={`practical-question-${item.id}`}
                      rows={2}
                      value={item.question}
                      onChange={(e) =>
                        onUpdatePractical(item.id, 'question', e.target.value)
                      }
                      placeholder="Enter practical question..."
                      className="w-full border-2 border-black bg-white px-3 py-2 text-sm font-bold leading-relaxed text-black placeholder:text-neutral-400 focus:bg-[#FFFDF0] focus:outline-none focus:shadow-[3px_3px_0px_0px_#000] transition-shadow resize-y"
                    />
                  </div>

                  {/* 2. Editable Code Block */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor={`practical-code-${item.id}`}
                        className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-black"
                      >
                        <Code2 className="h-3.5 w-3.5" strokeWidth={2.5} />
                        <span>Code</span>
                      </label>
                      <span className="border border-black bg-[#FFE600] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-black">
                        {language}
                      </span>
                    </div>
                    <textarea
                      id={`practical-code-${item.id}`}
                      rows={getCodeRows(item.code)}
                      spellCheck={false}
                      value={item.code}
                      onChange={(e) =>
                        onUpdatePractical(item.id, 'code', e.target.value)
                      }
                      placeholder="Write or paste code here..."
                      className="w-full border-2 border-black bg-[#FFFDF5] px-3.5 py-2.5 font-mono text-xs sm:text-[13px] leading-relaxed text-black placeholder:text-neutral-400 focus:bg-white focus:outline-none focus:shadow-[3px_3px_0px_0px_#000] transition-shadow resize-y"
                    />
                  </div>

                  {/* 4. Output Screenshot Placeholder Box */}
                  <div className="border-2 border-dashed border-black bg-[#F4F4F0] px-4 py-5 flex flex-col items-center justify-center text-center gap-1.5">
                    <ImageIcon
                      className="h-4 w-4 text-neutral-700"
                      strokeWidth={2.5}
                    />
                    <p className="font-mono text-xs font-bold text-neutral-700">
                      [ Output Screenshot Box will be added here in Word file ]
                    </p>
                  </div>
                </div>
              </article>
            ))}

            {/* 3. Add New Practical Manually Button */}
            <button
              type="button"
              onClick={onAddPractical}
              className="w-full inline-flex items-center justify-center gap-2 border-2 border-black bg-white hover:bg-[#FFE600] px-4 py-3 text-xs font-black uppercase tracking-wider text-black shadow-[4px_4px_0px_0px_#000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-[2px_2px_0px_0px_#000] transition-all cursor-pointer"
            >
              <Plus className="h-4 w-4" strokeWidth={2.5} />
              <span>Add New Practical Manually</span>
            </button>
          </div>
        ) : (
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
        )}
      </div>
    </section>
  )
}

export default PreviewSection
