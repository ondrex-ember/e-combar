'use client'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'

const LANGUAGES = [
  { code: 'cs', flag: '🇨🇿', name: 'CZ' },
  { code: 'en', flag: '🇬🇧', name: 'EN' },
  { code: 'de', flag: '🇩🇪', name: 'DE' },
  { code: 'fr', flag: '🇫🇷', name: 'FR' },
  { code: 'es', flag: '🇪🇸', name: 'ES' },
  { code: 'it', flag: '🇮🇹', name: 'IT' },
  { code: 'sk', flag: '🇸🇰', name: 'SK' },
  { code: 'pl', flag: '🇵🇱', name: 'PL' },
  { code: 'hu', flag: '🇭🇺', name: 'HU' },
  { code: 'sv', flag: '🇸🇪', name: 'SWE' },
  { code: 'fi', flag: '🇫🇮', name: 'FI' },
  { code: 'no', flag: '🇳🇴', name: 'NO' },
  { code: 'da', flag: '🇩🇰', name: 'DK' },
  { code: 'nl', flag: '🇳🇱', name: 'NL' },
  { code: 'ro', flag: '🇷🇴', name: 'RO' },
  { code: 'hr', flag: '🇭🇷', name: 'HR' },
  { code: 'sl', flag: '🇸🇮', name: 'SL' },
  { code: 'pt', flag: '🇵🇹', name: 'PT' },
  { code: 'ga', flag: '🇮🇪', name: 'GA' },
  { code: 'bg', flag: '🇧🇬', name: 'BG' }
]

export default function LanguageSwitcher({ currentLang }: { currentLang: string }) {
  const router = useRouter()
  // Default true = dark, protože většina uživatelů přišla na dark verzi
  // useEffect to okamžitě opraví podle localStorage
  const [isDark, setIsDark] = useState(true)

  useEffect(() => {
    const saved = localStorage.getItem('theme')
    // Pokud není nic uloženo → dark. Pokud 'light' → light.
    const dark = saved !== 'light'
    setIsDark(dark)
    if (dark) {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
  }, [])

  const toggleDark = () => {
    const newDark = !isDark
    setIsDark(newDark)
    if (newDark) {
      document.documentElement.classList.add('dark')
      localStorage.setItem('theme', 'dark')
    } else {
      document.documentElement.classList.remove('dark')
      localStorage.setItem('theme', 'light')
    }
  }

  const handleLanguageChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    document.cookie = `NEXT_LOCALE=${e.target.value}; path=/; max-age=31536000`
    router.refresh()
  }

  return (
    <div className="absolute top-6 right-8 flex items-center gap-4 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md px-4 py-2 rounded-full border border-slate-200 dark:border-slate-800 shadow-lg z-50 transition-all">
      <button onClick={toggleDark} className="text-xl hover:scale-125 transition-transform p-1">
        {isDark ? '☀️' : '🌙'}
      </button>
      <div className="w-[1px] h-4 bg-slate-300 dark:bg-slate-700" />
      <div className="flex items-center gap-2">
        <span className="text-xl">{LANGUAGES.find(l => l.code === currentLang)?.flag}</span>
        <select value={currentLang} onChange={handleLanguageChange} className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer">
          {LANGUAGES.map(lang => <option key={lang.code} value={lang.code} className="dark:bg-slate-900">{lang.name}</option>)}
        </select>
      </div>
    </div>
  )
}