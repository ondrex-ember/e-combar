'use client'
import { useState } from 'react'

interface BotResults {
  scannedUrl: string;
  cookies: { hasCMP: boolean; detectedPlatforms: string[] };
  legalNotice: { hasVATorID: boolean; hasEmail: boolean; impressumUrlFound: string | null };
  terms: { tcUrlFound: string | null; has14DayRule: boolean };
}

export default function ComplianceAuditorPage() {
  const [url, setUrl] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [botData, setBotData] = useState<BotResults | null>(null)

  // Manuální expertní přepínače (Pillars 1, 2, 3)
  const [manualChecks, setManualChecks] = useState({
    cookiesRejectBtn: false,
    checkoutObligation: false,
    omnibusPricing: false,
  })

  const handleScan = async () => {
    if (!url) return;
    setIsLoading(true);
    setError('');
    setBotData(null);

    try {
      const res = await fetch('/api/compliance-scanner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url })
      });
      const data = await res.json();
      
      if (data.success) {
        setBotData(data.data);
      } else {
        setError(data.error);
      }
    } catch (err: any) {
      setError('Kritická chyba při spojení se serverem.');
    } finally {
      setIsLoading(false);
    }
  }

  const toggleCheck = (key: keyof typeof manualChecks) => {
    setManualChecks(prev => ({ ...prev, [key]: !prev[key] }));
  }

  // --- VÝPOČET SKÓRE ---
  const calculateScore = () => {
    if (!botData) return 0;
    let score = 0;
    const totalPillars = 5;
    const pointsPerPillar = 100 / totalPillars; // 20 bodů za každý pilíř

    // Pillar 1: Cookies (Bot našel CMP + Člověk ověřil Reject tlačítko)
    if (botData.cookies.hasCMP && manualChecks.cookiesRejectBtn) score += pointsPerPillar;
    else if (manualChecks.cookiesRejectBtn || botData.cookies.hasCMP) score += (pointsPerPillar / 2);

    // Pillar 2: Checkout Button (Čistě manuální)
    if (manualChecks.checkoutObligation) score += pointsPerPillar;

    // Pillar 3: Omnibus (Čistě manuální)
    if (manualChecks.omnibusPricing) score += pointsPerPillar;

    // Pillar 4: Legal Notice / Impressum (Čistě BOT)
    if (botData.legalNotice.hasVATorID && botData.legalNotice.hasEmail) score += pointsPerPillar;
    else if (botData.legalNotice.hasVATorID || botData.legalNotice.hasEmail) score += (pointsPerPillar / 2);

    // Pillar 5: 14-Day Terms (Čistě BOT)
    if (botData.terms.has14DayRule) score += pointsPerPillar;
    else if (botData.terms.tcUrlFound) score += (pointsPerPillar / 2); // Alespoň má VOP

    return Math.round(score);
  }

  const currentScore = calculateScore();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 p-8 font-sans">
      <div className="max-w-5xl mx-auto">
        
        {/* HEADER */}
        <div className="mb-10">
          <h1 className="text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-purple-400 mb-2">
            EU Compliance Auditor (Hybrid)
          </h1>
          <p className="text-slate-400">Automatizovaný bot ve spolupráci s expertem. Odhalte rizika pokut podle GDPR, Omnibus a E-Commerce směrnic.</p>
        </div>

        {/* INPUT SEKCE */}
        <div className="flex gap-4 mb-10">
          <input 
            type="url" 
            placeholder="https://www.priklad-eshopu.cz" 
            className="flex-1 p-4 rounded-xl bg-slate-900 border border-slate-700 text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleScan()}
          />
          <button 
            onClick={handleScan}
            disabled={isLoading}
            className="px-8 py-4 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl transition-colors disabled:opacity-50"
          >
            {isLoading ? '🤖 Analyzuji...' : 'Spustit Audit'}
          </button>
        </div>

        {error && <div className="p-4 mb-8 bg-red-950/50 border border-red-800 text-red-400 rounded-xl font-bold">🚨 {error}</div>}

        {botData && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-700">
            
            {/* SCORE CARD */}
            <div className="mb-8 p-8 rounded-2xl border flex items-center justify-between shadow-2xl bg-slate-900 border-slate-800">
              <div>
                <h2 className="text-2xl font-bold text-white">Celkové Compliance Skóre</h2>
                <p className="text-slate-400 mt-1">Kombinace automatického a manuálního auditu.</p>
              </div>
              <div className={`text-6xl font-black ${currentScore >= 80 ? 'text-emerald-400' : currentScore >= 50 ? 'text-amber-400' : 'text-rose-400'}`}>
                {currentScore}%
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              
              {/* LEVÁ STRANA: CO ZJISTIL BOT */}
              <div className="space-y-6">
                <h3 className="text-xl font-bold text-indigo-400 flex items-center gap-2">
                  <span>🤖</span> Zjištění Bota (Automaticky)
                </h3>
                
                {/* Pillar 4: Impressum */}
                <div className="p-6 rounded-xl bg-slate-900 border border-slate-800">
                  <h4 className="font-bold text-white mb-3">Pillar 4: Provozovatel (Impressum)</h4>
                  <ul className="space-y-2 text-sm">
                    <li className="flex items-center gap-2">
                      {botData.legalNotice.hasVATorID ? '✅' : '❌'} <span className={botData.legalNotice.hasVATorID ? 'text-slate-300' : 'text-slate-500'}>Detekováno IČO / DIČ / VAT</span>
                    </li>
                    <li className="flex items-center gap-2">
                      {botData.legalNotice.hasEmail ? '✅' : '❌'} <span className={botData.legalNotice.hasEmail ? 'text-slate-300' : 'text-slate-500'}>Detekován kontaktní e-mail</span>
                    </li>
                  </ul>
                </div>

                {/* Pillar 5: 14 Days */}
                <div className="p-6 rounded-xl bg-slate-900 border border-slate-800">
                  <h4 className="font-bold text-white mb-3">Pillar 5: Obchodní podmínky (14 dnů)</h4>
                  <ul className="space-y-2 text-sm">
                    <li className="flex items-center gap-2">
                      {botData.terms.tcUrlFound ? '✅' : '⚠️'} <span className={botData.terms.tcUrlFound ? 'text-slate-300' : 'text-slate-500'}>Odkaz na Obchodní podmínky nalezen</span>
                    </li>
                    <li className="flex items-center gap-2">
                      {botData.terms.has14DayRule ? '✅' : '❌'} <span className={botData.terms.has14DayRule ? 'text-slate-300' : 'text-slate-500'}>Nalezena zmínka o 14denní lhůtě (T&C scan)</span>
                    </li>
                  </ul>
                </div>

                {/* Pillar 1 Hint: Cookies */}
                <div className="p-6 rounded-xl bg-slate-900 border border-slate-800">
                  <h4 className="font-bold text-white mb-3">Nápověda pro Pillar 1 (Cookies)</h4>
                  <p className="text-sm text-slate-400 mb-2">Bot hledal stopy po profi platformách v kódu.</p>
                  <div className="flex items-center gap-2 text-sm">
                    {botData.cookies.hasCMP ? '✅' : '⚠️'} 
                    <span className="text-slate-300">
                      {botData.cookies.hasCMP 
                        ? `Nalezena platforma: ${botData.cookies.detectedPlatforms.join(', ')}` 
                        : 'Neznámé vlastní řešení nebo chybí.'}
                    </span>
                  </div>
                </div>

              </div>

              {/* PRAVÁ STRANA: CO ZJIŠŤUJE ČLOVĚK */}
              <div className="space-y-6">
                <h3 className="text-xl font-bold text-purple-400 flex items-center gap-2">
                  <span>🧑‍⚖️</span> Expertní ověření (Manuálně)
                </h3>
                
                {/* Pillar 1: Cookies Manual */}
                <label className="flex items-start gap-4 p-6 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer hover:bg-slate-800/50 transition-colors">
                  <div className="pt-1">
                    <input type="checkbox" className="w-5 h-5 rounded border-slate-600 text-purple-600 focus:ring-purple-500 bg-slate-950" checked={manualChecks.cookiesRejectBtn} onChange={() => toggleCheck('cookiesRejectBtn')} />
                  </div>
                  <div>
                    <h4 className="font-bold text-white mb-1">Pillar 1: Cookie Opt-Out (GDPR)</h4>
                    <p className="text-sm text-slate-400">Obsahuje Cookie lišta stejně jasné tlačítko "Odmítnout vše" jako "Přijmout vše"? Nejsou marketingové cookies předzaškrtnuté?</p>
                  </div>
                </label>

                {/* Pillar 2: Checkout Obligation */}
                <label className="flex items-start gap-4 p-6 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer hover:bg-slate-800/50 transition-colors">
                  <div className="pt-1">
                    <input type="checkbox" className="w-5 h-5 rounded border-slate-600 text-purple-600 focus:ring-purple-500 bg-slate-950" checked={manualChecks.checkoutObligation} onChange={() => toggleCheck('checkoutObligation')} />
                  </div>
                  <div>
                    <h4 className="font-bold text-white mb-1">Pillar 2: Order Button (CRD Směrnice)</h4>
                    <p className="text-sm text-slate-400">Obsahuje finální tlačítko v košíku formulaci typu "Objednávka zavazující k platbě" nebo "Kupte nyní"?</p>
                  </div>
                </label>

                {/* Pillar 3: Omnibus */}
                <label className="flex items-start gap-4 p-6 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer hover:bg-slate-800/50 transition-colors">
                  <div className="pt-1">
                    <input type="checkbox" className="w-5 h-5 rounded border-slate-600 text-purple-600 focus:ring-purple-500 bg-slate-950" checked={manualChecks.omnibusPricing} onChange={() => toggleCheck('omnibusPricing')} />
                  </div>
                  <div>
                    <h4 className="font-bold text-white mb-1">Pillar 3: Slevy & Recenze (Omnibus)</h4>
                    <p className="text-sm text-slate-400">Jsou u zlevněných produktů uvedeny nejnižší ceny za posledních 30 dnů? Je jasné, jak e-shop ověřuje recenze?</p>
                  </div>
                </label>

              </div>

            </div>
          </div>
        )}

      </div>
    </div>
  )
}
