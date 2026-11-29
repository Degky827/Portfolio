import { memo } from 'react'
import { getSkillIcon } from '../skills3d/SkillIconMapper'

const TECH_BRAND_COLORS = {
  REACT: '#61DAFB',
  'REACT.JS': '#61DAFB',
  REACTJS: '#61DAFB',
  'REACT NATIVE': '#61DAFB',
  JAVASCRIPT: '#F7DF1E',
  JS: '#F7DF1E',
  TYPESCRIPT: '#3178C6',
  TS: '#3178C6',
  TAILWIND: '#38BDF8',
  TAILWINDCSS: '#38BDF8',
  'TAILWIND CSS': '#38BDF8',
  FLUTTER: '#54C5F8',
  DART: '#0175C2',
  'NODE.JS': '#5FA04E',
  NODEJS: '#5FA04E',
  NODE: '#5FA04E',
  EXPRESS: '#A8B3CF',
  'EXPRESS.JS': '#A8B3CF',
  MONGODB: '#47A248',
  MONGO: '#47A248',
  FIREBASE: '#FFCA28',
  POSTGRESQL: '#4169E1',
  POSTGRES: '#4169E1',
  MYSQL: '#00758F',
  SQLITE: '#003B57',
  REDIS: '#DC382D',
  DOCKER: '#2496ED',
  KUBERNETES: '#326CE5',
  GIT: '#F05032',
  GITHUB: '#E6EDF3',
  PYTHON: '#3776AB',
  DJANGO: '#092E20',
  FASTAPI: '#009688',
  FLASK: '#E6EDF3',
  NEXTJS: '#FFFFFF',
  'NEXT.JS': '#FFFFFF',
  NEXT: '#FFFFFF',
  VUE: '#42B883',
  'VUE.JS': '#42B883',
  VUEJS: '#42B883',
  ANGULAR: '#DD0031',
  SVELTE: '#FF3E00',
  GRAPHQL: '#E10098',
  PRISMA: '#2D3748',
  VERCEL: '#FFFFFF',
  HTML: '#E34F26',
  HTML5: '#E34F26',
  CSS: '#1572B6',
  CSS3: '#1572B6',
  PHP: '#777BB4',
  LARAVEL: '#FF2D20',
  SWIFT: '#F05138',
  KOTLIN: '#7F52FF',
  GO: '#00ADD8',
  GOLANG: '#00ADD8',
  RUST: '#DEA584',
  CPLUSPLUS: '#00599C',
  'C++': '#00599C',
  C: '#A8B9CC',
  JAVA: '#ED8B00',
  LINUX: '#FCC624',
  UBUNTU: '#E95420',
  FIGMA: '#F24E1E',
  SOCKETDOTIO: '#010101',
  'SOCKET.IO': '#E6EDF3',
  REDUX: '#764ABC',
  SASS: '#CC6699',
  SCSS: '#CC6699',
  SUPABASE: '#3ECF8E',
  CISCO: '#1BA0D7',
  'C#': '#239120',
  CSHARP: '#239120',
}

const ProjectTechPill = memo(function ProjectTechPill({ name, size = 'sm', className = '' }) {
  if (!name) return null
  const cleanName = String(name).trim()
  if (!cleanName) return null

  const upper = cleanName.toUpperCase()
  const IconComponent = getSkillIcon(cleanName)
  const brandColor = TECH_BRAND_COLORS[upper] || null
  const isSmall = size === 'sm'

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-semibold rounded-lg select-none transition-transform hover:scale-105 shrink-0 ${
        isSmall
          ? 'px-2 py-0.5 text-[10px] sm:text-[11px]'
          : 'px-2.5 py-1 text-xs sm:text-sm'
      } bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700/80 shadow-xs ${className}`}
      title={cleanName}
    >
      <IconComponent
        size={isSmall ? 12 : 15}
        style={brandColor ? { color: brandColor } : undefined}
        className={brandColor ? 'shrink-0' : 'text-blue-500 dark:text-cyan-400 shrink-0'}
      />
      <span className="truncate max-w-[130px]">{cleanName}</span>
    </span>
  )
})

export default ProjectTechPill
