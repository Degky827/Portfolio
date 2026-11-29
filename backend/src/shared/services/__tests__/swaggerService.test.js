const {
  analyzeSwaggerDocument,
  hashDocument,
  swaggerDocument,
  verifyServedSwagger,
} = require('../swaggerService')

function validDocument() {
  return {
    openapi: '3.0.3',
    info: { title: 'Test API', version: '1.0.0' },
    paths: {
      '/health': {
        get: { responses: { 200: { description: 'Healthy' } } },
      },
    },
    components: { schemas: { Health: { type: 'object' } } },
  }
}

describe('swaggerService', () => {
  it('validates the exact OpenAPI contract served by the application', () => {
    const analysis = analyzeSwaggerDocument()

    expect(analysis.verified).toBe(true)
    expect(analysis.issues).toEqual([])
    expect(analysis.totalEndpoints).toBeGreaterThan(0)
    expect(analysis.totalOperations).toBeGreaterThan(0)
    expect(analysis.specHash).toBe(hashDocument(swaggerDocument))
    expect(analysis.document).toBe(swaggerDocument)
  })

  it('reports structural failures instead of treating a loaded JSON file as verified', () => {
    const document = validDocument()
    document.openapi = '2.0'
    document.paths['/health'].get.responses = {}

    const analysis = analyzeSwaggerDocument(document)

    expect(analysis.verified).toBe(false)
    expect(analysis.issues).toEqual(expect.arrayContaining([
      expect.stringContaining('OpenAPI 3.x version'),
      expect.stringContaining('Operation responses defined'),
    ]))
  })

  it('reports unresolved local schema references', () => {
    const document = validDocument()
    document.paths['/health'].get.responses['200'].content = {
      'application/json': {
        schema: { $ref: '#/components/schemas/Missing' },
      },
    }

    const analysis = analyzeSwaggerDocument(document)

    expect(analysis.verified).toBe(false)
    expect(analysis.issues).toEqual(expect.arrayContaining([
      expect.stringContaining('#/components/schemas/Missing'),
    ]))
  })

  it('compares the SHA-256 of the live served JSON with the loaded contract', async () => {
    const document = validDocument()
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => document,
    })

    const result = await verifyServedSwagger(
      { socket: { localPort: 5000, localAddress: '127.0.0.1' } },
      hashDocument(document),
    )

    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:5000/api/docs.json',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
    expect(result.matches).toBe(true)
    expect(result.detail).toContain('exactly matches')
  })

  it('fails verification when the served document differs', async () => {
    const document = validDocument()
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ...document, info: { ...document.info, version: '2.0.0' } }),
    })

    const result = await verifyServedSwagger(
      { socket: { localPort: 5000, localAddress: '0.0.0.0' } },
      hashDocument(document),
    )

    expect(result.served).toBe(true)
    expect(result.matches).toBe(false)
    expect(result.detail).toContain('differs')
  })
})
