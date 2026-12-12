import { useEffect, useState } from 'react'
import { FileText, Settings } from 'lucide-react'
import InputSection from './components/InputSection'
import PreviewSection from './components/PreviewSection'
import SettingsModal from './components/SettingsModal'
import {
  ApiKeyError,
  clearExtractionState,
  clearLegacyWorkspaceStorage,
  clearStoredApiKey,
  extractSheetContextAndQuestions,
  generateBatchesFromIndex,
  generatePracticalCode,
  getEffectiveApiKey,
  getStoredApiKey,
  loadSavedExtractionState,
  loadSavedFormState,
  loadSavedPracticals,
  loadSavedReferenceContext,
  RateLimitError,
  regenerateSinglePractical,
  saveExtractionState,
  saveFormStateToStorage,
  savePracticalsToStorage,
  saveReferenceContextToStorage,
  saveStoredApiKey,
} from './services/gemini'

let fallbackIdCounter = 0

function createPracticalId() {
  fallbackIdCounter += 1
  return `${Date.now().toString()}${Math.random().toString(36).slice(2)}${fallbackIdCounter}`
}

function attachIds(items) {
  return items.map((item) => ({
    ...item,
    id: createPracticalId(),
  }))
}

function App() {
  const [initialForm] = useState(() => loadSavedFormState())
  const [headerDetails, setHeaderDetails] = useState(() => ({
    subjectName: initialForm?.headerDetails?.subjectName || '',
    studentName: initialForm?.headerDetails?.studentName || '',
    rollNumber: initialForm?.headerDetails?.rollNumber || '',
  }))
  const [language, setLanguage] = useState(
    () => initialForm?.language || 'Auto-Detect (from questions)',
  )
  const [detectedLanguage, setDetectedLanguage] = useState(
    () => initialForm?.detectedLanguage || '',
  )
  const [customLanguage, setCustomLanguage] = useState(
    () => initialForm?.customLanguage || '',
  )
  const [referenceBook, setReferenceBook] = useState(
    () => initialForm?.referenceBook || '',
  )
  const [inputMode, setInputMode] = useState(
    () => initialForm?.inputMode || 'paste',
  )
  const [questionsText, setQuestionsText] = useState(
    () => initialForm?.questionsText || '',
  )
  const [uploadedFile, setUploadedFile] = useState(null)

  const [generatedPracticals, setGeneratedPracticals] = useState(() =>
    loadSavedPracticals(),
  )
  const [extractedQuestions, setExtractedQuestions] = useState(
    () => loadSavedExtractionState().questions,
  )
  const [referenceContext, setReferenceContext] = useState(() =>
    loadSavedReferenceContext(),
  )
  const [currentPracticalIndex, setCurrentPracticalIndex] = useState(0)
  const [isGenerating, setIsGenerating] = useState(false)
  const [generationStatus, setGenerationStatus] = useState('')
  const [regeneratingId, setRegeneratingId] = useState(null)
  const [isExporting, setIsExporting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [isApiKeyError, setIsApiKeyError] = useState(false)
  const [isRateLimitHit, setIsRateLimitHit] = useState(false)

  const [storedApiKey, setStoredApiKey] = useState(() => getStoredApiKey())
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [settingsNotice, setSettingsNotice] = useState('')

  useEffect(() => {
    clearLegacyWorkspaceStorage()
  }, [])

  useEffect(() => {
    saveFormStateToStorage({
      headerDetails,
      language,
      detectedLanguage,
      customLanguage,
      referenceBook,
      inputMode,
      questionsText,
    })
  }, [
    headerDetails,
    language,
    detectedLanguage,
    customLanguage,
    referenceBook,
    inputMode,
    questionsText,
  ])

  useEffect(() => {
    savePracticalsToStorage(generatedPracticals)
  }, [generatedPracticals])

  useEffect(() => {
    saveExtractionState({
      questions: extractedQuestions,
      nextIndex: generatedPracticals.length,
    })
  }, [extractedQuestions, generatedPracticals.length])

  useEffect(() => {
    saveReferenceContextToStorage(referenceContext)
  }, [referenceContext])

  const clearErrorState = () => {
    if (errorMessage) setErrorMessage('')
    if (isApiKeyError) setIsApiKeyError(false)
    if (isRateLimitHit) setIsRateLimitHit(false)
  }

  const resetGeneratedProgress = () => {
    setGeneratedPracticals([])
    setExtractedQuestions([])
    setReferenceContext('')
    setDetectedLanguage('')
    setCurrentPracticalIndex(0)
    savePracticalsToStorage([])
    clearExtractionState()
    saveReferenceContextToStorage('')
  }

  const handleGenerationError = (err, fallbackMessage) => {
    if (err instanceof RateLimitError) {
      setIsRateLimitHit(true)
      setIsApiKeyError(false)
      setErrorMessage(err.message)
    } else if (err instanceof ApiKeyError) {
      setIsApiKeyError(true)
      setIsRateLimitHit(false)
      setErrorMessage(err.message)
    } else {
      setIsApiKeyError(false)
      setIsRateLimitHit(false)
      setErrorMessage(err instanceof Error ? err.message : fallbackMessage)
    }
  }

  const handleHeaderChange = (field, value) => {
    setHeaderDetails((prev) => ({
      ...prev,
      [field]: value,
    }))
  }

  const handleLanguageChange = (nextLanguage) => {
    clearErrorState()
    if (nextLanguage !== 'Auto-Detect (from questions)') {
      setDetectedLanguage('')
    }
    setLanguage(nextLanguage)
  }

  const handleCustomLanguageChange = (nextCustom) => {
    clearErrorState()
    setCustomLanguage(nextCustom)
  }

  const handleInputModeChange = (nextMode) => {
    clearErrorState()
    setInputMode(nextMode)
  }

  const handleQuestionsTextChange = (nextText) => {
    clearErrorState()
    if (nextText !== questionsText) {
      resetGeneratedProgress()
    }
    setQuestionsText(nextText)
  }

  const handleFileUpload = (file) => {
    clearErrorState()
    resetGeneratedProgress()
    setUploadedFile(file)
  }

  const handleRemoveFile = () => {
    clearErrorState()
    resetGeneratedProgress()
    setUploadedFile(null)
  }

  const openSettingsModal = (notice = '') => {
    setSettingsNotice(notice)
    setIsSettingsOpen(true)
  }

  const closeSettingsModal = () => {
    setIsSettingsOpen(false)
    setSettingsNotice('')
  }

  const effectiveLanguage =
    language === 'Auto-Detect (from questions)' && detectedLanguage
      ? detectedLanguage
      : language

  const runBatchesFromIndex = async ({
    questions,
    startIndex,
    apiKey,
    languageOverride = effectiveLanguage,
    contextText = referenceContext,
    clearExisting = false,
  }) => {
    if (!Array.isArray(questions) || startIndex >= questions.length) {
      return
    }

    if (clearExisting) {
      setGeneratedPracticals([])
      setCurrentPracticalIndex(0)
    }

    setIsGenerating(true)
    setGenerationStatus(
      `Generating code: ${startIndex + 1} / ${questions.length}...`,
    )

    try {
      await generateBatchesFromIndex({
        questions,
        startIndex,
        language: languageOverride,
        customLanguage,
        referenceBook,
        referenceContext: contextText,
        apiKey,
        onProgress: (statusText) => setGenerationStatus(statusText),
        onBatchComplete: (batch) => {
          setGeneratedPracticals((prev) => [...prev, ...attachIds(batch)])
        },
      })
      setExtractedQuestions([])
    } catch (err) {
      handleGenerationError(
        err,
        'Failed to generate practical code. Please try again.',
      )
    } finally {
      setIsGenerating(false)
      setGenerationStatus('')
    }
  }

  const handleSaveApiKey = (newKey) => {
    const saved = saveStoredApiKey(newKey)
    setStoredApiKey(saved)
    clearErrorState()
    closeSettingsModal()

    if (
      saved &&
      !isGenerating &&
      extractedQuestions.length > 0 &&
      generatedPracticals.length < extractedQuestions.length
    ) {
      void runBatchesFromIndex({
        questions: extractedQuestions,
        startIndex: generatedPracticals.length,
        apiKey: saved,
      })
    }
  }

  const handleClearApiKey = () => {
    clearStoredApiKey()
    setStoredApiKey('')
    setSettingsNotice('')
  }

  const handleExtractFirst = async () => {
    if (isGenerating) return
    clearErrorState()

    const currentKey = getEffectiveApiKey()
    if (!currentKey) {
      setStoredApiKey('')
      openSettingsModal('Please enter your Gemini API Key first.')
      return
    }

    setIsGenerating(true)
    setGenerationStatus('Reading PDF/image schemas & questions...')

    try {
      const {
        detectedLanguage: nextDetected,
        referenceContext: nextContext,
        questions,
      } = await extractSheetContextAndQuestions({
        inputMode,
        questionsText,
        uploadedFile,
        apiKey: currentKey,
        onProgress: (statusText) => setGenerationStatus(statusText),
      })

      setGeneratedPracticals([])
      setCurrentPracticalIndex(0)
      setExtractedQuestions(questions)
      setReferenceContext(nextContext || '')
      setDetectedLanguage(nextDetected || '')
    } catch (err) {
      handleGenerationError(
        err,
        'Failed to extract questions and context from the file. Please try again.',
      )
    } finally {
      setIsGenerating(false)
      setGenerationStatus('')
    }
  }

  const handleGenerate = async () => {
    clearErrorState()

    const currentKey = getEffectiveApiKey()
    if (!currentKey) {
      setStoredApiKey('')
      openSettingsModal('Please enter your Gemini API Key first.')
      return
    }

    // Use already-extracted questions & user-edited context without re-running Step 1
    if (
      extractedQuestions.length > 0 &&
      generatedPracticals.length < extractedQuestions.length
    ) {
      await runBatchesFromIndex({
        questions: extractedQuestions,
        startIndex: generatedPracticals.length,
        apiKey: currentKey,
      })
      return
    }

    setIsGenerating(true)
    setGenerationStatus('Extracting questions...')
    setGeneratedPracticals([])
    setExtractedQuestions([])
    setReferenceContext('')
    setDetectedLanguage('')
    setCurrentPracticalIndex(0)

    try {
      await generatePracticalCode({
        language,
        customLanguage,
        referenceBook,
        inputMode,
        questionsText,
        uploadedFile,
        apiKey: currentKey,
        onProgress: (statusText) => setGenerationStatus(statusText),
        onQuestionsExtracted: (
          questions,
          extractedContext,
          extractedLanguage,
        ) => {
          setExtractedQuestions(questions)
          setReferenceContext(extractedContext || '')
          setDetectedLanguage(extractedLanguage || '')
        },
        onBatchComplete: (batch) => {
          setGeneratedPracticals((prev) => [...prev, ...attachIds(batch)])
        },
      })
      setExtractedQuestions([])
    } catch (err) {
      handleGenerationError(
        err,
        'Failed to generate practical code. Please try again.',
      )
    } finally {
      setIsGenerating(false)
      setGenerationStatus('')
    }
  }

  const handleResumeGeneration = async () => {
    if (
      isGenerating ||
      extractedQuestions.length === 0 ||
      generatedPracticals.length >= extractedQuestions.length
    ) {
      return
    }

    clearErrorState()

    const currentKey = getEffectiveApiKey()
    if (!currentKey) {
      setStoredApiKey('')
      openSettingsModal('Please enter your Gemini API Key first.')
      return
    }

    await runBatchesFromIndex({
      questions: extractedQuestions,
      startIndex: generatedPracticals.length,
      apiKey: currentKey,
    })
  }

  const handleRestartFromBeginning = async () => {
    if (isGenerating || extractedQuestions.length === 0) return

    clearErrorState()

    const currentKey = getEffectiveApiKey()
    if (!currentKey) {
      setStoredApiKey('')
      openSettingsModal('Please enter your Gemini API Key first.')
      return
    }

    await runBatchesFromIndex({
      questions: extractedQuestions,
      startIndex: 0,
      apiKey: currentKey,
      clearExisting: true,
    })
  }

  const handleDismissResume = () => {
    setExtractedQuestions([])
    setIsRateLimitHit(false)
  }

  const handleClearAll = () => {
    if (isGenerating || isExporting || regeneratingId) return
    clearErrorState()
    resetGeneratedProgress()
    setQuestionsText('')
    setUploadedFile(null)
  }

  const handleUpdatePractical = (id, field, value) => {
    setGeneratedPracticals((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item)),
    )
  }

  const handleDeletePractical = (id) => {
    const deleteIdx = generatedPracticals.findIndex((item) => item.id === id)
    if (deleteIdx === -1) return

    const nextPracticals = generatedPracticals.filter((item) => item.id !== id)
    setGeneratedPracticals(nextPracticals)

    if (nextPracticals.length === 0) {
      setCurrentPracticalIndex(0)
    } else if (deleteIdx < currentPracticalIndex) {
      setCurrentPracticalIndex((prev) => Math.max(0, prev - 1))
    } else if (currentPracticalIndex >= nextPracticals.length) {
      setCurrentPracticalIndex(nextPracticals.length - 1)
    }
  }

  const handleRegeneratePractical = async (id) => {
    const target = generatedPracticals.find((item) => item.id === id)
    if (!target || isGenerating || regeneratingId) return

    clearErrorState()

    const currentKey = getEffectiveApiKey()
    if (!currentKey) {
      setStoredApiKey('')
      openSettingsModal('Please enter your Gemini API Key first.')
      return
    }

    setRegeneratingId(id)

    try {
      const updated = await regenerateSinglePractical({
        language: effectiveLanguage,
        customLanguage,
        referenceBook,
        referenceContext,
        number: target.number,
        question: target.question,
        apiKey: currentKey,
      })

      setGeneratedPracticals((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, code: updated.code } : item,
        ),
      )
    } catch (err) {
      handleGenerationError(
        err,
        'Failed to regenerate practical code. Please try again.',
      )
    } finally {
      setRegeneratingId(null)
    }
  }

  const handleAddPractical = () => {
    const maxNumber = generatedPracticals.reduce((max, item) => {
      const num = Number(item.number)
      return Number.isFinite(num) && num > max ? num : max
    }, 0)

    const nextPracticals = [
      ...generatedPracticals,
      {
        id: createPracticalId(),
        number: maxNumber + 1,
        question: '',
        code: '',
      },
    ]

    setGeneratedPracticals(nextPracticals)
    setCurrentPracticalIndex(nextPracticals.length - 1)
  }

  const handleDownloadDocx = async () => {
    clearErrorState()
    setIsExporting(true)

    try {
      const { exportPracticalsToDocx } = await import('./services/wordExport')
      await exportPracticalsToDocx({
        headerDetails,
        practicals: generatedPracticals,
        language: displayLanguage,
      })
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to export the Word document. Please try again.',
      )
    } finally {
      setIsExporting(false)
    }
  }

  const displayLanguage =
    language === 'Other (Custom)'
      ? customLanguage.trim() || 'Custom'
      : language === 'Auto-Detect (from questions)'
        ? detectedLanguage || 'Auto-Detected'
        : language

  const hasApiKey = Boolean(storedApiKey)
  const totalExtractedCount = extractedQuestions.length
  const remainingQuestionsCount = Math.max(
    0,
    totalExtractedCount - generatedPracticals.length,
  )

  return (
    <div className="min-h-screen text-black flex flex-col overflow-x-hidden">
      {/* Top Navbar */}
      <header className="sticky top-0 z-10 h-16 bg-[#FFFDF7] border-b-2 border-black">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center border-2 border-black bg-[#FFE600] text-black shadow-[3px_3px_0px_0px_#000]">
              <FileText className="h-4 w-4" strokeWidth={2.5} />
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-lg font-black uppercase tracking-tight text-black">
                PracticalGen
              </span>
              <span className="hidden sm:inline-flex items-center border-2 border-black bg-[#A5F3FC] px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase text-black shadow-[2px_2px_0px_0px_#000]">
                Word File Builder
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden md:inline-flex items-center gap-2 border-2 border-black bg-[#BEF264] px-2.5 py-1 font-mono text-[11px] font-bold uppercase text-black shadow-[2px_2px_0px_0px_#000]">
              <span className="inline-block h-2 w-2 bg-black" />
              <span>Workspace Ready</span>
            </div>

            <button
              type="button"
              onClick={() => openSettingsModal('')}
              aria-label="Open API Settings"
              className="inline-flex items-center gap-2 border-2 border-black bg-white hover:bg-[#FFE600] px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-black shadow-[2px_2px_0px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5" strokeWidth={2.5} />
              <span>Settings</span>
              <span
                title={hasApiKey ? 'Gemini API Key Saved' : 'No API Key Saved'}
                className="inline-flex items-center gap-1"
              >
                <span
                  className={`inline-block h-2 w-2 rounded-full border border-black ${
                    hasApiKey ? 'bg-emerald-500' : 'bg-red-500'
                  }`}
                />
                <span className="hidden sm:inline text-[10px]">
                  {hasApiKey ? 'Key Saved' : 'No Key'}
                </span>
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          {/* Left / Top Panel: Input Section */}
          <InputSection
            headerDetails={headerDetails}
            onHeaderChange={handleHeaderChange}
            language={language}
            detectedLanguage={detectedLanguage}
            onLanguageChange={handleLanguageChange}
            customLanguage={customLanguage}
            onCustomLanguageChange={handleCustomLanguageChange}
            referenceBook={referenceBook}
            onReferenceBookChange={setReferenceBook}
            inputMode={inputMode}
            onInputModeChange={handleInputModeChange}
            questionsText={questionsText}
            onQuestionsTextChange={handleQuestionsTextChange}
            uploadedFile={uploadedFile}
            onFileUpload={handleFileUpload}
            onRemoveFile={handleRemoveFile}
            referenceContext={referenceContext}
            onReferenceContextChange={setReferenceContext}
            extractedCount={extractedQuestions.length}
            onExtractFirst={handleExtractFirst}
            onGenerate={handleGenerate}
            isGenerating={isGenerating}
            generationStatus={generationStatus}
            errorMessage={errorMessage}
            isApiKeyError={isApiKeyError}
            onOpenSettings={() => openSettingsModal('')}
          />

          {/* Right / Bottom Panel: Preview & Export Section */}
          <PreviewSection
            practicals={generatedPracticals}
            currentIndex={currentPracticalIndex}
            onChangeIndex={setCurrentPracticalIndex}
            headerDetails={headerDetails}
            language={displayLanguage}
            isGenerating={isGenerating}
            generationStatus={generationStatus}
            totalExtractedCount={totalExtractedCount}
            remainingCount={remainingQuestionsCount}
            hasReferenceContext={Boolean(referenceContext.trim())}
            isRateLimitHit={isRateLimitHit}
            regeneratingId={regeneratingId}
            isExporting={isExporting}
            onUpdatePractical={handleUpdatePractical}
            onDeletePractical={handleDeletePractical}
            onRegeneratePractical={handleRegeneratePractical}
            onResumeGeneration={handleResumeGeneration}
            onRestartFromBeginning={handleRestartFromBeginning}
            onDismissResume={handleDismissResume}
            onOpenSettings={() => openSettingsModal('')}
            onClearAll={handleClearAll}
            onAddPractical={handleAddPractical}
            onDownloadDocx={handleDownloadDocx}
          />
        </div>
      </main>

      {/* Settings Modal */}
      {isSettingsOpen && (
        <SettingsModal
          storedApiKey={storedApiKey}
          noticeMessage={settingsNotice}
          onClose={closeSettingsModal}
          onSaveKey={handleSaveApiKey}
          onClearKey={handleClearApiKey}
        />
      )}
    </div>
  )
}

export default App
