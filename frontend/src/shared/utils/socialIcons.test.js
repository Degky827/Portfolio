import { describe, it, expect } from 'vitest'
import {
  FaGithub, FaLinkedin, FaTelegram, FaYoutube, FaXTwitter,
  FaDiscord, FaWhatsapp, FaInstagram, FaFacebook, FaTiktok,
  FaReddit, FaMedium, FaStackOverflow, FaDev, FaTwitch,
} from 'react-icons/fa6'
import { resolveSocialIcon } from './socialIcons'

describe('resolveSocialIcon', () => {
  it.each([
    ['github', FaGithub],
    ['linkedin', FaLinkedin],
    ['telegram', FaTelegram],
    ['youtube', FaYoutube],
    ['x', FaXTwitter],
    ['twitter', FaXTwitter],
    ['discord', FaDiscord],
    ['whatsapp', FaWhatsapp],
    ['instagram', FaInstagram],
    ['facebook', FaFacebook],
    ['tiktok', FaTiktok],
    ['reddit', FaReddit],
    ['medium', FaMedium],
    ['stackoverflow', FaStackOverflow],
    ['devto', FaDev],
    ['dev', FaDev],
    ['twitch', FaTwitch],
  ])('maps %s to its platform icon', (platform, icon) => {
    expect(resolveSocialIcon(platform)).toBe(icon)
  })

  it('keeps icons distinct when more than four social links are rendered', () => {
    const platforms = ['github', 'linkedin', 'telegram', 'youtube', 'x', 'discord', 'whatsapp']

    expect(new Set(platforms.map(resolveSocialIcon)).size).toBe(platforms.length)
  })
})
