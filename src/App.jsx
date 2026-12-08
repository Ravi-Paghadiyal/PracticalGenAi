import { useState } from 'react'
import { FileText } from 'lucide-react'
import InputSection from './components/InputSection'
import PreviewSection from './components/PreviewSection'
import { generatePracticalCode } from './services/gemini'

let fallbackIdCounter = 0

function createPracticalId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  fallbackIdCounter += 1
  return `practical-${Date.now()}-${fallbackIdCounter}`
}

function attachIds(items) {
  return items.map((item) => ({
    ...item,
    id: createPracticalId(),
  }))
}

function App() {
  const [headerDetails, setHeaderDetails] = useState({
    subjectName: '',
    studentName: '',
    rollNumber: '',
  })
  const [language, setLanguage] = useState('Auto-Detect (from questions)')
  const [customLanguage, setCustomLanguage] = useState('')
  const [inputMode, setInputMode] = useState('paste')
  const [questionsText, setQuestionsText] = useState('')
  const [uploadedFile, setUploadedFile] = useState(null)

  const [generatedPracticals, setGeneratedPracticals] = useState([])
  const [isGenerating, setIsGenerating] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const handleHeaderChange = (field, value) => {
    setHeaderDetails((prev) => ({
      ...prev,
      [field]: value,
    }))
  }

  const handleLanguageChange = (nextLanguage) => {
    setErrorMessage('')
    setLanguage(nextLanguage)
  }

  const handleCustomLanguageChange = (nextCustom) => {
    if (errorMessage) setErrorMessage('')
    setCustomLanguage(nextCustom)
  }

  const handleInputModeChange = (nextMode) => {
    setErrorMessage('')
    setInputMode(nextMode)
  }

  const handleQuestionsTextChange = (nextText) => {
    if (errorMessage) setErrorMessage('')
    setQuestionsText(nextText)
  }

  const handleFileUpload = (file) => {
    setErrorMessage('')
    setUploadedFile(file)
  }

  const handleRemoveFile = () => {
    setErrorMessage('')
    setUploadedFile(null)
  }

  const handleGenerate = async () => {
    setErrorMessage('')
    setIsGenerating(true)

    try {
      const results = await generatePracticalCode({
        language,
        customLanguage,
        inputMode,
        questionsText,
        uploadedFile,
      })
      setGeneratedPracticals(attachIds(results))
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to generate practical code. Please try again.',
      )
    } finally {
      setIsGenerating(false)
    }
  }

  const handleUpdatePractical = (id, field, value) => {
    setGeneratedPracticals((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item)),
    )
  }

  const handleDeletePractical = (id) => {
    setGeneratedPracticals((prev) => prev.filter((item) => item.id !== id))
  }

  const handleAddPractical = () => {
    setGeneratedPracticals((prev) => {
      const maxNumber = prev.reduce((max, item) => {
        const num = Number(item.number)
        return Number.isFinite(num) && num > max ? num : max
      }, 0)

      return [
        ...prev,
        {
          id: createPracticalId(),
          number: maxNumber + 1,
          question: '',
          code: '',
        },
      ]
    })
  }

  const handleDownloadDocx = async () => {
    setErrorMessage('')
    setIsExporting(true)

    try {
      const { exportPracticalsToDocx } = await import('./services/wordExport')
      await exportPracticalsToDocx({
        headerDetails,
        practicals: generatedPracticals,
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
        ? 'Auto-Detected'
        : language

  return (
    <div className="min-h-screen text-black flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-10 h-16 bg-[#FFFDF7] border-b-2 border-black">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center border-2 border-black bg-[#FFE600] text-black shadow-[3px_3px_0px_0px_#000]">
              <FileText className="h-4 w-4" strokeWidth={2.5} />
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-lg font-black uppercase tracking-tight text-black">
                PracticalGen
              </span>
              <span className="inline-flex items-center border-2 border-black bg-[#A5F3FC] px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase text-black shadow-[2px_2px_0px_0px_#000]">
                Word File Builder
              </span>
            </div>
          </div>

          <div className="hidden sm:inline-flex items-center gap-2 border-2 border-black bg-[#BEF264] px-2.5 py-1 font-mono text-[11px] font-bold uppercase text-black shadow-[2px_2px_0px_0px_#000]">
            <span className="inline-block h-2 w-2 bg-black" />
            <span>Workspace Ready</span>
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
            onLanguageChange={handleLanguageChange}
            customLanguage={customLanguage}
            onCustomLanguageChange={handleCustomLanguageChange}
            inputMode={inputMode}
            onInputModeChange={handleInputModeChange}
            questionsText={questionsText}
            onQuestionsTextChange={handleQuestionsTextChange}
            uploadedFile={uploadedFile}
            onFileUpload={handleFileUpload}
            onRemoveFile={handleRemoveFile}
            onGenerate={handleGenerate}
            isGenerating={isGenerating}
            errorMessage={errorMessage}
          />

          {/* Right / Bottom Panel: Preview & Export Section */}
          <PreviewSection
            practicals={generatedPracticals}
            headerDetails={headerDetails}
            language={displayLanguage}
            isGenerating={isGenerating}
            isExporting={isExporting}
            onUpdatePractical={handleUpdatePractical}
            onDeletePractical={handleDeletePractical}
            onAddPractical={handleAddPractical}
            onDownloadDocx={handleDownloadDocx}
          />
        </div>
      </main>
    </div>
  )
}

export default App
