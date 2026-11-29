const crypto = require('crypto')
const swaggerDocument = require('../../../swagger.json')

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace']

function collectLocalReferences(value, references = []) {
  if (!value || typeof value !== 'object') return references
  if (typeof value.$ref === 'string' && value.$ref.startsWith('#/')) {
    references.push(value.$ref)
  }
  for (const child of Object.values(value)) {
    collectLocalReferences(child, references)
  }
  return references
}

function resolveLocalReference(document, reference) {
  return reference.slice(2).split('/').reduce((current, segment) => {
    const key = segment.replace(/~1/g, '/').replace(/~0/g, '~')
    return current == null ? undefined : current[key]
  }, document)
}

function hashDocument(document) {
  return crypto.createHash('sha256').update(JSON.stringify(document)).digest('hex')
}

function analyzeSwaggerDocument(document = swaggerDocument) {
  const checks = []
  const paths = document?.paths || {}
  const pathEntries = Object.entries(paths)
  const operations = pathEntries.flatMap(([pathName, pathItem]) =>
    Object.entries(pathItem || {})
      .filter(([method]) => HTTP_METHODS.includes(method.toLowerCase()))
      .map(([method, operation]) => ({ pathName, method, operation: operation || {} })),
  )

  checks.push({
    id: 'openapi-version',
    label: 'OpenAPI 3.x version',
    passed: typeof document?.openapi === 'string' && /^3\./.test(document.openapi),
    detail: document?.openapi || 'Missing openapi version',
  })
  checks.push({
    id: 'api-info',
    label: 'API title and version',
    passed: Boolean(document?.info?.title && document?.info?.version),
    detail: `${document?.info?.title || 'Missing title'} ${document?.info?.version || ''}`.trim(),
  })
  checks.push({
    id: 'paths',
    label: 'Documented API paths',
    passed: pathEntries.length > 0,
    detail: `${pathEntries.length} paths`,
  })
  checks.push({
    id: 'operations',
    label: 'Documented operations',
    passed: operations.length > 0,
    detail: `${operations.length} operations`,
  })

  const missingResponses = operations.filter(({ operation }) =>
    !operation.responses || Object.keys(operation.responses).length === 0,
  )
  checks.push({
    id: 'responses',
    label: 'Operation responses defined',
    passed: missingResponses.length === 0,
    detail: missingResponses.length === 0
      ? 'Every operation defines at least one response'
      : `${missingResponses.length} operation(s) missing responses`,
  })

  const schemas = document?.components?.schemas || {}
  checks.push({
    id: 'schemas',
    label: 'Component schemas',
    passed: Object.keys(schemas).length > 0,
    detail: `${Object.keys(schemas).length} schemas`,
  })

  const localReferences = collectLocalReferences(document)
  const unresolvedReferences = [...new Set(localReferences.filter((reference) => {
    return resolveLocalReference(document, reference) === undefined
  }))]
  checks.push({
    id: 'references',
    label: 'Local schema references',
    passed: unresolvedReferences.length === 0,
    detail: unresolvedReferences.length === 0
      ? `${localReferences.length} local references resolved`
      : `Unresolved: ${unresolvedReferences.join(', ')}`,
  })

  const verified = checks.every((check) => check.passed)
  return {
    document,
    verified,
    checks,
    issues: checks.filter((check) => !check.passed).map((check) => `${check.label}: ${check.detail}`),
    specHash: hashDocument(document || {}),
    title: document?.info?.title || 'Portfolio API',
    version: document?.info?.version || 'unknown',
    openapi: document?.openapi || 'unknown',
    description: document?.info?.description || '',
    totalEndpoints: pathEntries.length,
    totalOperations: operations.length,
    totalTags: (document?.tags || []).length,
    totalSchemas: Object.keys(schemas).length,
    serverUrl: document?.servers?.[0]?.url || '',
    contact: document?.info?.contact?.name || '',
  }
}

async function verifyServedSwagger(req, expectedHash) {
  const port = req?.socket?.localPort
  const address = req?.socket?.localAddress
  if (!port || !address) {
    return { checked: false, served: false, matches: false, status: null, detail: 'Local server socket is unavailable' }
  }

  const host = ['0.0.0.0', '::'].includes(address) ? '127.0.0.1' : address
  const authority = host.includes(':') ? `[${host}]` : host

  try {
    const response = await fetch(`http://${authority}:${port}/api/docs.json`, {
      signal: AbortSignal.timeout(2500),
    })
    if (!response.ok) {
      return {
        checked: true,
        served: false,
        matches: false,
        status: response.status,
        detail: `GET /api/docs.json returned HTTP ${response.status}`,
      }
    }

    const servedDocument = await response.json()
    const matches = hashDocument(servedDocument) === expectedHash
    return {
      checked: true,
      served: true,
      matches,
      status: response.status,
      detail: matches
        ? 'Served /api/docs.json exactly matches the loaded OpenAPI contract'
        : 'Served /api/docs.json differs from the loaded OpenAPI contract',
    }
  } catch (error) {
    return {
      checked: true,
      served: false,
      matches: false,
      status: null,
      detail: `Unable to fetch /api/docs.json: ${error.message}`,
    }
  }
}

module.exports = { swaggerDocument, analyzeSwaggerDocument, verifyServedSwagger, hashDocument }
