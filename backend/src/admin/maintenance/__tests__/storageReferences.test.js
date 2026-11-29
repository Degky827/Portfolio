const {
  collectReferenceStrings,
  getFileReferenceKeys,
} = require('../maintenance.controller')

describe('maintenance storage reference matching', () => {
  it('collects local paths, URL pathnames, and basenames from nested documents', () => {
    const references = new Set()

    collectReferenceStrings({
      thumbnail: '/uploads/projects/site.png?version=2',
      images: ['https://api.example.com/minio/portfolio/cv/document.pdf'],
      nested: { description: 'projects/site.png' },
    }, references)

    expect(references.has('/uploads/projects/site.png')).toBe(true)
    expect(references.has('site.png')).toBe(true)
    expect(references.has('/minio/portfolio/cv/document.pdf')).toBe(true)
    expect(references.has('document.pdf')).toBe(true)
  })

  it('normalizes Cloudinary versioned URLs to their public IDs', () => {
    const references = new Set()

    collectReferenceStrings(
      'https://res.cloudinary.com/demo/image/upload/v1740000000/portfolio/team/avatar.png',
      references,
    )

    expect(references.has('portfolio/team/avatar.png')).toBe(true)
    expect(references.has('portfolio/team/avatar')).toBe(true)
    expect(references.has('avatar.png')).toBe(true)
  })

  it('matches local storage keys without relying on duplicate basenames', () => {
    const keys = getFileReferenceKeys({
      key: 'projects/site.png',
      name: 'site.png',
      url: '/uploads/projects/site.png',
    })

    expect(keys.has('projects/site.png')).toBe(true)
    expect(keys.has('site.png')).toBe(true)
    expect(keys.has('/uploads/projects/site.png')).toBe(true)
  })

  it('supports encoded MinIO object paths and Cloudinary public IDs', () => {
    const minioKeys = getFileReferenceKeys({
      key: 'cv/my document.pdf',
      name: 'my document.pdf',
      url: '/minio/portfolio/cv/my%20document.pdf',
    })
    const cloudinaryKeys = getFileReferenceKeys({
      key: 'portfolio/team/avatar',
      publicId: 'portfolio/team/avatar',
      name: 'avatar.png',
      url: 'https://res.cloudinary.com/demo/image/upload/v1/portfolio/team/avatar.png',
    })

    expect(minioKeys.has('cv/my document.pdf')).toBe(true)
    expect(minioKeys.has('my document.pdf')).toBe(true)
    expect(cloudinaryKeys.has('portfolio/team/avatar')).toBe(true)
    expect(cloudinaryKeys.has('avatar.png')).toBe(true)
  })
})
