import { Globe } from 'lucide-react'
import {
  FaGithub, FaLinkedin, FaTelegram, FaYoutube, FaXTwitter,
  FaDiscord, FaWhatsapp, FaInstagram, FaFacebook, FaTiktok,
  FaReddit, FaMedium, FaStackOverflow, FaDev, FaTwitch,
} from 'react-icons/fa6'

export function resolveSocialIcon(platform) {
  switch ((platform || '').trim().toLowerCase()) {
    case 'github': return FaGithub
    case 'linkedin': return FaLinkedin
    case 'telegram': return FaTelegram
    case 'youtube': return FaYoutube
    case 'x':
    case 'twitter':
    case 'twitter / x': return FaXTwitter
    case 'discord': return FaDiscord
    case 'whatsapp': return FaWhatsapp
    case 'instagram': return FaInstagram
    case 'facebook': return FaFacebook
    case 'tiktok': return FaTiktok
    case 'reddit': return FaReddit
    case 'medium': return FaMedium
    case 'stackoverflow':
    case 'stack overflow': return FaStackOverflow
    case 'devto':
    case 'dev':
    case 'dev.to': return FaDev
    case 'twitch': return FaTwitch
    default: return Globe
  }
}
