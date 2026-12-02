const { predictFormFields, generateAdminGuide } = require('../services/adminAi.service')

async function autofillController(req, res) {
  try {
    const {
      featureType,
      title,
      notes,
      imageUrl,
      imageData,
      fileData,
      fileName,
      extractedText,
      currentValues,
    } = req.body || {}

    if (!featureType || typeof featureType !== 'string') {
      return res.status(400).json({ success: false, message: 'featureType is required' })
    }

    const hasTitle = typeof title === 'string' && title.trim().length > 0
    const hasNotes = typeof notes === 'string' && notes.trim().length > 0
    const hasImageUrl = typeof imageUrl === 'string' && imageUrl.trim().length > 0
    const hasImageData = Boolean(imageData && typeof imageData.base64 === 'string' && imageData.base64.trim())
    const hasFileData = Boolean(
      fileData && (
        (typeof fileData.base64 === 'string' && fileData.base64.trim()) ||
        (typeof fileData.extractedText === 'string' && fileData.extractedText.trim()) ||
        (typeof fileData.fileName === 'string' && fileData.fileName.trim())
      ),
    )
    const hasExtractedText = typeof extractedText === 'string' && extractedText.trim().length > 0

    if (!hasTitle && !hasNotes && !hasImageUrl && !hasImageData && !hasFileData && !hasExtractedText) {
      return res.status(400).json({
        success: false,
        message: 'Please upload a file or enter a title/notes for AI to scan and fill the form.',
      })
    }

    const result = await predictFormFields({
      featureType,
      title,
      notes,
      imageUrl,
      imageData,
      fileData,
      fileName,
      extractedText,
      currentValues,
    })

    return res.json({
      success: true,
      featureType: result.featureType,
      fields: result.fields,
      source: result.source,
      scanSummary: result.scanSummary,
    })
  } catch (error) {
    console.error('[admin-ai] autofill error:', error)
    return res.status(500).json({
      success: false,
      message: 'Failed to scan file and generate AI predictions',
    })
  }
}

async function guideController(req, res) {
  try {
    const { currentRoute, pageLabel, question, history, formContext } = req.body || {}
    const result = await generateAdminGuide({
      currentRoute,
      pageLabel,
      question,
      history,
      formContext,
    })

    return res.json({
      success: true,
      answer: result.answer,
      source: result.source,
    })
  } catch (error) {
    console.error('[admin-ai] guide error:', error)
    return res.status(500).json({
      success: false,
      message: 'Failed to generate admin guidance',
    })
  }
}

module.exports = {
  autofillController,
  guideController,
}
