import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  AlignLeft,
  BookOpen,
  Check,
  ChevronDown,
  FileImage,
  FileText,
  Loader2,
  PenLine,
  ScanSearch,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'

const REEMA_THAREJA_PRESET = 'Data Structures Using C by Reema Thareja'

const AUTO_DETECT_OPTION = 'Auto-Detect (from questions)'
const OTHER_CUSTOM_OPTION = 'Other (Custom)'

const LANGUAGES = [
  AUTO_DETECT_OPTION,
  'C',
  'C++',
  'Java',
  'Python',
  'PHP',
  'SQL',
  'HTML/CSS/JS',
  'NoSQL',
  OTHER_CUSTOM_OPTION,
]

const ACCEPTED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'application/pdf',
])

const ACCEPTED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.pdf']

function isAcceptedFile(file) {
  if (!file) return false
  if (ACCEPTED_MIME_TYPES.has(file.type)) return true
  const lowerName = file.name.toLowerCase()
  return ACCEPTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext))
}

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const INPUT_CLASS =
  'w-full border-2 border-black bg-white px-3 py-2 text-sm font-medium text-black placeholder:text-neutral-400 focus:bg-[#FFFDF0] focus:outline-none focus:shadow-[3px_3px_0px_0px_#000] disabled:bg-neutral-100 disabled:text-neutral-500 transition-shadow'

function InputSection({
  headerDetails,
  onHeaderChange,
  language,
  detectedLanguage,
  onLanguageChange,
  customLanguage,
  onCustomLanguageChange,
  referenceBook,
  onReferenceBookChange,
  inputMode,
  onInputModeChange,
  questionsText,
  onQuestionsTextChange,
  uploadedFile,
  onFileUpload,
  onRemoveFile,
  referenceContext,
  onReferenceContextChange,
  extractedCount,
  onExtractFirst,
  onGenerate,
  isGenerating,
  generationStatus,
  errorMessage,
  isApiKeyError,
  onOpenSettings,
}) {
  const [isDragging, setIsDragging] = useState(false)
  const [fileError, setFileError] = useState('')
  const [isContextExpanded, setIsContextExpanded] = useState(false)
  const fileInputRef = useRef(null)

  useEffect(() => {
    if (!uploadedFile && fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }, [uploadedFile])

  const handleSelectedFile = (file) => {
    if (!file || isGenerating) return
    if (!isAcceptedFile(file)) {
      setFileError('Please upload a PNG, JPG, or PDF file.')
      return
    }
    setFileError('')
    onFileUpload(file)
  }

  const handleDragOver = (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (!isGenerating && !isDragging) setIsDragging(true)
  }

  const handleDragLeave = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
    if (isGenerating) return
    const file = e.dataTransfer?.files?.[0]
    handleSelectedFile(file)
  }

  const handleFileInputChange = (e) => {
    const file = e.target.files?.[0]
    handleSelectedFile(file)
  }

  const handleRemove = () => {
    if (isGenerating) return
    setFileError('')
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
    onRemoveFile()
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!isGenerating) {
      onGenerate()
    }
  }

  const isPdf =
    uploadedFile &&
    (uploadedFile.type === 'application/pdf' ||
      uploadedFile.name.toLowerCase().endsWith('.pdf'))

  return (
    <section
      aria-labelledby="input-section-heading"
      className="lg:col-span-5 bg-white border-2 border-black shadow-[6px_6px_0px_0px_#000]"
    >
      <div className="px-5 py-3.5 bg-[#FFE600] border-b-2 border-black flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <PenLine className="h-4 w-4 text-black" strokeWidth={2.5} />
          <h1
            id="input-section-heading"
            className="text-sm font-black uppercase tracking-wider text-black"
          >
            Input
          </h1>
        </div>
        <span className="border-2 border-black bg-white px-2 py-0.5 font-mono text-[11px] font-bold uppercase text-black">
          STEP 01
        </span>
      </div>

      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5">
        {/* 1. Header Details */}
        <fieldset className="space-y-3" disabled={isGenerating}>
          <div className="flex items-center justify-between">
            <legend className="font-mono text-xs font-bold uppercase tracking-wider text-black">
              Header Details
            </legend>
            <span className="border border-black bg-[#F4F4F0] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-neutral-700">
              Optional
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="subject-name"
                className="block text-xs font-bold text-black mb-1"
              >
                Subject Name
              </label>
              <input
                id="subject-name"
                type="text"
                value={headerDetails.subjectName}
                onChange={(e) => onHeaderChange('subjectName', e.target.value)}
                placeholder="e.g., Java Programming"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="student-name"
                className="block text-xs font-bold text-black mb-1"
              >
                Student Name
              </label>
              <input
                id="student-name"
                type="text"
                value={headerDetails.studentName}
                onChange={(e) => onHeaderChange('studentName', e.target.value)}
                placeholder="Full name"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="roll-number"
                className="block text-xs font-bold text-black mb-1"
              >
                Roll Number / Enrollment No
              </label>
              <input
                id="roll-number"
                type="text"
                value={headerDetails.rollNumber}
                onChange={(e) => onHeaderChange('rollNumber', e.target.value)}
                placeholder="e.g., 240101045"
                className={INPUT_CLASS}
              />
            </div>
          </div>
        </fieldset>

        {/* 2. Programming Language */}
        <div className="space-y-2.5">
          <div>
            <label
              htmlFor="programming-language"
              className="block font-mono text-xs font-bold uppercase tracking-wider text-black mb-2"
            >
              Programming Language
            </label>
            <div className="relative">
              <select
                id="programming-language"
                value={language}
                disabled={isGenerating}
                onChange={(e) => onLanguageChange(e.target.value)}
                className="w-full appearance-none border-2 border-black bg-white pl-3 pr-9 py-2 text-sm font-bold text-black focus:bg-[#FFFDF0] focus:outline-none focus:shadow-[3px_3px_0px_0px_#000] disabled:bg-neutral-100 disabled:text-neutral-500 transition-shadow cursor-pointer disabled:cursor-not-allowed"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-black"
                strokeWidth={2.5}
                aria-hidden="true"
              />
            </div>
          </div>

          {language === AUTO_DETECT_OPTION && detectedLanguage && (
            <div className="flex items-center">
              <span className="inline-flex items-center gap-1.5 border-2 border-black bg-[#BEF264] px-2.5 py-1 font-mono text-[11px] font-black uppercase text-black shadow-[2px_2px_0px_0px_#000]">
                <Check className="h-3.5 w-3.5" strokeWidth={3} />
                <span>Detected &amp; Locked: {detectedLanguage}</span>
              </span>
            </div>
          )}

          {language === OTHER_CUSTOM_OPTION && (
            <div>
              <label
                htmlFor="custom-language"
                className="block text-xs font-bold text-black mb-1"
              >
                Custom Language / Framework
              </label>
              <input
                id="custom-language"
                type="text"
                disabled={isGenerating}
                value={customLanguage}
                onChange={(e) => onCustomLanguageChange(e.target.value)}
                placeholder="e.g., React, Spring Boot, Shell Script, Assembly"
                className={INPUT_CLASS}
              />
            </div>
          )}
        </div>

        {/* 2b. Reference Book (Optional) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="reference-book"
              className="font-mono text-xs font-bold uppercase tracking-wider text-black"
            >
              Reference Book
            </label>
            <span className="border border-black bg-[#F4F4F0] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-neutral-700">
              Optional
            </span>
          </div>

          <input
            id="reference-book"
            type="text"
            disabled={isGenerating}
            value={referenceBook}
            onChange={(e) => onReferenceBookChange(e.target.value)}
            placeholder="e.g., Data Structures Using C - Reema Thareja"
            className={INPUT_CLASS}
          />

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => onReferenceBookChange(REEMA_THAREJA_PRESET)}
              className={`inline-flex items-center gap-1.5 border-2 border-black px-2.5 py-1 font-mono text-[11px] font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                referenceBook === REEMA_THAREJA_PRESET
                  ? 'bg-[#FFE600] text-black shadow-[2px_2px_0px_0px_#000]'
                  : 'bg-[#FFFDF7] hover:bg-[#FFE600] text-black shadow-[2px_2px_0px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none'
              }`}
            >
              <BookOpen className="h-3 w-3" strokeWidth={2.5} />
              <span>Reema Thareja (DS in C)</span>
            </button>

            {referenceBook && (
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => onReferenceBookChange('')}
                className="inline-flex items-center gap-1 border-2 border-black bg-white hover:bg-[#FF6B6B] px-2 py-1 font-mono text-[11px] font-bold text-black transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <X className="h-3 w-3" strokeWidth={2.5} />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {/* 3. Input Mode Tabs */}
        <div className="space-y-3">
          <div
            role="tablist"
            aria-label="Question input mode"
            className="grid grid-cols-2 gap-1.5 border-2 border-black bg-[#F4F4F0] p-1"
          >
            <button
              type="button"
              role="tab"
              disabled={isGenerating}
              aria-selected={inputMode === 'paste'}
              onClick={() => {
                setFileError('')
                onInputModeChange('paste')
              }}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold uppercase tracking-wide transition cursor-pointer disabled:cursor-not-allowed ${
                inputMode === 'paste'
                  ? 'border-2 border-black bg-[#A5F3FC] text-black shadow-[2px_2px_0px_0px_#000]'
                  : 'border-2 border-transparent text-neutral-600 hover:text-black'
              }`}
            >
              <AlignLeft className="h-3.5 w-3.5" strokeWidth={2.5} />
              <span>Paste Questions</span>
            </button>

            <button
              type="button"
              role="tab"
              disabled={isGenerating}
              aria-selected={inputMode === 'upload'}
              onClick={() => {
                setFileError('')
                onInputModeChange('upload')
              }}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold uppercase tracking-wide transition cursor-pointer disabled:cursor-not-allowed ${
                inputMode === 'upload'
                  ? 'border-2 border-black bg-[#A5F3FC] text-black shadow-[2px_2px_0px_0px_#000]'
                  : 'border-2 border-transparent text-neutral-600 hover:text-black'
              }`}
            >
              <Upload className="h-3.5 w-3.5" strokeWidth={2.5} />
              <span>Upload Sheet</span>
            </button>
          </div>

          {inputMode === 'paste' ? (
            <div>
              <label htmlFor="questions-textarea" className="sr-only">
                Paste practical questions
              </label>
              <textarea
                id="questions-textarea"
                rows={7}
                disabled={isGenerating}
                value={questionsText}
                onChange={(e) => onQuestionsTextChange(e.target.value)}
                placeholder={
                  'Paste one or more practical questions here...\n\nExample:\n1. Write a program to demonstrate constructor overloading.\n2. Write a program to implement single inheritance.'
                }
                className="w-full border-2 border-black bg-white px-3.5 py-2.5 text-sm font-medium leading-relaxed text-black placeholder:text-neutral-400 focus:bg-[#FFFDF0] focus:outline-none focus:shadow-[3px_3px_0px_0px_#000] disabled:bg-neutral-100 disabled:text-neutral-500 transition-shadow resize-y min-h-[168px]"
              />
            </div>
          ) : (
            <div>
              <input
                ref={fileInputRef}
                id="sheet-file-input"
                type="file"
                disabled={isGenerating}
                accept=".png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf"
                onChange={handleFileInputChange}
                className="sr-only"
              />

              {!uploadedFile ? (
                <label
                  htmlFor="sheet-file-input"
                  onDragOver={handleDragOver}
                  onDragEnter={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`flex flex-col items-center justify-center border-2 border-dashed border-black px-4 py-8 text-center transition min-h-[168px] ${
                    isGenerating
                      ? 'bg-neutral-100 cursor-not-allowed opacity-70'
                      : isDragging
                        ? 'bg-[#FFE600] cursor-pointer'
                        : 'bg-[#FFFDF7] hover:bg-[#FFF9DB] cursor-pointer'
                  }`}
                >
                  <div className="mb-3 flex h-10 w-10 items-center justify-center border-2 border-black bg-white text-black shadow-[2px_2px_0px_0px_#000]">
                    <Upload className="h-4 w-4" strokeWidth={2.5} />
                  </div>
                  <p className="text-xs font-bold text-black">
                    Drag &amp; drop your practical sheet here, or{' '}
                    <span className="underline decoration-2 underline-offset-2">
                      browse
                    </span>
                  </p>
                  <p className="mt-1 font-mono text-[11px] font-medium text-neutral-600">
                    SUPPORTS PNG, JPG, OR PDF FILES
                  </p>
                </label>
              ) : (
                <div className="border-2 border-black bg-[#F4F4F0] p-4 min-h-[168px] flex flex-col justify-between">
                  <div className="flex items-start justify-between gap-3 border-2 border-black bg-white p-3 shadow-[3px_3px_0px_0px_#000]">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center border-2 border-black bg-[#A5F3FC] text-black">
                        {isPdf ? (
                          <FileText className="h-4 w-4" strokeWidth={2.5} />
                        ) : (
                          <FileImage className="h-4 w-4" strokeWidth={2.5} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-black">
                          {uploadedFile.name}
                        </p>
                        <p className="font-mono text-xs text-neutral-600">
                          {formatFileSize(uploadedFile.size)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={handleRemove}
                      aria-label="Remove uploaded file"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center border-2 border-black bg-[#FF6B6B] text-black hover:bg-black hover:text-white disabled:opacity-50 transition cursor-pointer disabled:cursor-not-allowed"
                    >
                      <X className="h-4 w-4" strokeWidth={2.5} />
                    </button>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 flex-wrap">
                    <p className="font-mono text-[11px] font-bold uppercase text-neutral-700">
                      {extractedCount > 0
                        ? `${extractedCount} questions extracted`
                        : 'File attached and ready'}
                    </p>

                    {extractedCount === 0 && (
                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={onExtractFirst}
                        className="inline-flex items-center gap-1.5 border-2 border-black bg-white hover:bg-[#A5F3FC] px-2.5 py-1 font-mono text-[11px] font-bold uppercase text-black shadow-[2px_2px_0px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
                      >
                        <ScanSearch className="h-3.5 w-3.5" strokeWidth={2.5} />
                        <span>Scan PDF Context First</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {fileError && (
                <p
                  className="mt-2 border-2 border-black bg-[#FF6B6B] px-2.5 py-1.5 text-xs font-bold text-black"
                  role="alert"
                >
                  {fileError}
                </p>
              )}
            </div>
          )}

          {Boolean(referenceContext) && (
            <div className="border-2 border-black bg-[#FFF9DB] shadow-[3px_3px_0px_0px_#000]">
              <button
                type="button"
                aria-expanded={isContextExpanded}
                onClick={() => setIsContextExpanded((prev) => !prev)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#FEF08A] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Check className="h-3.5 w-3.5 shrink-0 text-black" strokeWidth={3} />
                  <span className="font-mono text-[11px] font-black uppercase text-black truncate">
                    View / Edit PDF Context (Tables / Schemas / Notes)
                  </span>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-black transition-transform ${
                    isContextExpanded ? 'rotate-180' : ''
                  }`}
                  strokeWidth={2.5}
                />
              </button>

              {isContextExpanded && (
                <div className="border-t-2 border-black bg-white p-3 space-y-2">
                  <label
                    htmlFor="reference-context-editor"
                    className="block font-mono text-[10px] font-bold uppercase text-neutral-700"
                  >
                    Shared tables, column names, sample rows, structs &amp; notes sent with every batch
                  </label>
                  <textarea
                    id="reference-context-editor"
                    rows={6}
                    disabled={isGenerating}
                    value={referenceContext}
                    onChange={(e) => onReferenceContextChange(e.target.value)}
                    placeholder="Extracted tables, schemas, or instructions..."
                    className="w-full border-2 border-black bg-[#FFFDF5] px-2.5 py-2 font-mono text-xs leading-relaxed text-black focus:bg-white focus:outline-none focus:shadow-[2px_2px_0px_0px_#000] disabled:bg-neutral-100 resize-y"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Error Message */}
        {errorMessage && (
          <div
            role="alert"
            className="flex flex-col gap-2.5 border-2 border-black bg-[#FF6B6B] px-3.5 py-2.5 text-xs font-bold text-black shadow-[3px_3px_0px_0px_#000]"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="h-4 w-4 shrink-0 mt-0.5"
                strokeWidth={2.5}
              />
              <p className="leading-relaxed">{errorMessage}</p>
            </div>
            {isApiKeyError && (
              <div>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1.5 border-2 border-black bg-white hover:bg-[#FFE600] px-2.5 py-1 font-mono text-[11px] font-black uppercase text-black shadow-[2px_2px_0px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                >
                  Open Settings
                </button>
              </div>
            )}
          </div>
        )}

        {/* 4. Primary Action */}
        <button
          type="submit"
          disabled={isGenerating}
          className="w-full inline-flex items-center justify-center gap-2 border-2 border-black bg-[#FFE600] hover:bg-[#FFD000] px-4 py-3 text-sm font-black uppercase tracking-wider text-black shadow-[4px_4px_0px_0px_#000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-[2px_2px_0px_0px_#000] disabled:bg-[#FEF08A] disabled:cursor-wait transition-all cursor-pointer"
        >
          {isGenerating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.5} />
              <span>{generationStatus || 'Generating Practical Code...'}</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" strokeWidth={2.5} />
              <span>Generate Practical Code</span>
            </>
          )}
        </button>
      </form>
    </section>
  )
}

export default InputSection
