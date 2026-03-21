'use client'
import { useState, useEffect } from 'react'

interface BotResults {
  scannedUrl: string;
  isProtected?: boolean; // Vlajka detekce ochrany
  platform: { 
    isShoptet: boolean; 
    isUsercentrics: boolean; 
    isUpgates: boolean;
    isWooCommerce: boolean;
  };
  cookies: { 
    hasCMP: boolean; 
    detectedPlatforms: string[]; 
    shoptetHasReject: boolean; 
    ucHasReject: boolean;
    upgatesHasReject: boolean;
    wooHasReject: boolean;
  };
  legalNotice: { hasVATorID: boolean; hasEmail: boolean; impressumUrlFound: string | null };
  terms: { tcUrlFound: string | null; has14DayRule: boolean };
}

export default function ComplianceAuditorPage() {
  const [url, setUrl] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [botData, setBotData] = useState<BotResults | null>(null)

  const [manualChecks, setManualChecks] = useState({
    cookiesRejectBtn: false,
    checkoutObligation: false,
    omnibusPricing: false,
    legalNotice: false, // Přidáno pro případ, že bot je zablokován
    terms14Days: false  // Přidáno pro případ, že bot je zablokován
  })

  // Automatické zaškrtnutí Cookies u známých platforem
  useEffect(() => {
    if (!botData || botData.isProtected) return;
    
    const autoShoptet = botData.platform.isShoptet && botData.cookies.shoptetHasReject;
    const autoUsercentrics = botData.platform.isUsercentrics && botData.cookies.ucHasReject;
    const autoUpgates = botData.platform.isUpgates && botData.cookies.upgatesHasReject;
    const autoWoo = botData.platform.isWooCommerce && botData.cookies.wooHasReject;
    
    if (autoShoptet || autoUsercentrics || autoUpgates || autoWoo) {
      setManualChecks(prev => ({ ...prev, cookiesRejectBtn: true }));
    }
    
    // Auto-fill manuálních tlačítek, pokud bot prošel
    if (botData.legalNotice.hasVATorID && botData.legalNotice.hasEmail) {
        setManualChecks(prev => ({ ...prev, legalNotice: true }));
    }
    if (botData.terms.has14DayRule) {
        setManualChecks(prev => ({ ...prev, terms14Days: true }));
    }

  }, [botData])

  const handleScan = async () => {
    if (!url) return;
    setIsLoading(true); setError(''); setBotData(null);
    setManualChecks({ cookiesRejectBtn: false, checkoutObligation: false, omnibusPricing: false, legalNotice: false, terms14Days: false });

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

  const calculateScore = () => {
    if (!botData) return 0;
    let score = 0;
    const pointsPerPillar = 20; 

    // Pillar 1: Cookies
    const autoPassed = (botData.platform.isShoptet && botData.cookies.shoptetHasReject) || 
                       (botData.platform.isUsercentrics && botData.cookies.ucHasReject) ||
                       (botData.platform.isUpgates && botData.cookies.upgatesHasReject) ||
                       (botData.platform.isWooCommerce && botData.cookies.wooHasReject);
                       
    if (manualChecks.cookiesRejectBtn || autoPassed) score += pointsPerPillar;
    else if (botData.cookies.hasCMP) score += (pointsPerPillar / 2);

    // Pillar 2 & 3
    if (manualChecks.checkoutObligation) score += pointsPerPillar;
    if (manualChecks.omnibusPricing) score += pointsPerPillar;

    // Pillar 4
    if (manualChecks.legalNotice || (botData.legalNotice.hasVATorID && botData.legalNotice.hasEmail)) score += pointsPerPillar;
    else if (!botData.isProtected && (botData.legalNotice.hasVATorID || botData.legalNotice.hasEmail)) score += (pointsPerPillar / 2);

    // Pillar 5
    if (manualChecks.terms14Days || botData.terms.has14DayRule) score += pointsPerPillar;
    else if (!botData.isProtected && botData.terms.tcUrlFound) score += (pointsPerPillar / 2); 

    return Math.round(score);
  }

  const currentScore = calculateScore();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 p-8 font-sans">
      <div className="max-w-5xl mx-auto">
        
        <div className="mb-10">
          <h1 className="text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-purple-400 mb-2">
            EU Compliance Auditor
          </h1>
          <p className="text-slate-400">Automatizovaný audit s chytrou detekcí e-commerce platforem a anti-bot ochran.</p>
        </div>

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
            onClick={handleScan} disabled={isLoading}
            className="px-8 py-4 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl transition-colors disabled:opacity-50"
          >
            {isLoading ? '🤖 Analyzuji...' : 'Spustit Audit'}
          </button>
        </div>

        {error && <div className="p-4 mb-8 bg-red-950/50 border border-red-800 text-red-400 rounded-xl font-bold">🚨 {error}</div>}

        {botData && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-700">
            
            {botData.isProtected && (
              <div className="mb-8 p-6 bg-orange-950/40 border-2 border-orange-800/50 rounded-2xl shadow-lg">
                <div className="flex items-center gap-3 mb-2">
                  <span className="text-3xl">🛡️</span>
                  <h3 className="text-xl font-bold text-orange-400">Detekována silná Anti-Bot ochrana</h3>
                </div>
                <p className="text-slate-300 ml-11">
                  Server aktivně blokuje automatizované skenování (typicky Cloudflare nebo silný WAF). 
                  Náš bot nesmí dovnitř, takže je nutné dokončit audit kompletně <strong>manuálně v expertní sekci</strong>.
                </p>
              </div>
            )}

            <div className="mb-8 p-8 rounded-2xl border flex items-center justify-between shadow-2xl bg-slate-900 border-slate-800">
              <div>
                <h2 className="text-2xl font-bold text-white">Celkové Compliance Skóre</h2>
                <div className="flex flex-wrap gap-2 mt-2">
                    {botData.isProtected && (
                      <span className="px-3 py-1 bg-slate-800 text-slate-400 text-xs font-bold rounded border border-slate-700">
                        ⚠️ Režim manuálního auditu
                      </span>
                    )}
                    {botData.platform.isShoptet && (
                      <span className="px-3 py-1 bg-green-900/50 text-green-400 text-xs font-bold rounded border border-green-800">
                        🟢 Platforma: Shoptet
                      </span>
                    )}
                    {botData.platform.isUpgates && (
                      <span className="px-3 py-1 bg-orange-900/50 text-orange-400 text-xs font-bold rounded border border-orange-800">
                        🟠 Platforma: Upgates
                      </span>
                    )}
                    {botData.platform.isWooCommerce && (
                      <span className="px-3 py-1 bg-purple-900/50 text-purple-400 text-xs font-bold rounded border border-purple-800">
                        🟣 Platforma: WooCommerce / WP
                      </span>
                    )}
                    {botData.platform.isUsercentrics && (
                      <span className="px-3 py-1 bg-blue-900/50 text-blue-400 text-xs font-bold rounded border border-blue-800">
                        🛡️ CMP: Usercentrics
                      </span>
                    )}
                    {botData.cookies.detectedPlatforms.length > 0 && !botData.platform.isUsercentrics && (
                      <span className="px-3 py-1 bg-blue-900/50 text-blue-400 text-xs font-bold rounded border border-blue-800">
                        🛡️ CMP: {botData.cookies.detectedPlatforms[0]}
                      </span>
                    )}
                </div>
              </div>
              <div className={`text-6xl font-black ${currentScore >= 80 ? 'text-emerald-400' : currentScore >= 50 ? 'text-amber-400' : 'text-rose-400'}`}>
                {currentScore}%
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              
              <div className="space-y-6 opacity-90">
                <h3 className="text-xl font-bold text-indigo-400 flex items-center gap-2"><span>🤖</span> Zjištění Bota</h3>
                
                <div className={`p-6 rounded-xl border ${botData.isProtected ? 'bg-slate-900/50 border-slate-800/50' : 'bg-slate-900 border-slate-800'}`}>
                  <h4 className="font-bold text-white mb-3">Pillar 4: Provozovatel</h4>
                  {botData.isProtected ? (
                    <p className="text-sm text-slate-500 italic">Ověřte manuálně v sekci vpravo.</p>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      <li>{botData.legalNotice.hasVATorID ? '✅' : '❌'} IČO / DIČ / VAT</li>
                      <li>{botData.legalNotice.hasEmail ? '✅' : '❌'} E-mail</li>
                    </ul>
                  )}
                </div>

                <div className={`p-6 rounded-xl border ${botData.isProtected ? 'bg-slate-900/50 border-slate-800/50' : 'bg-slate-900 border-slate-800'}`}>
                  <h4 className="font-bold text-white mb-3">Pillar 5: Obchodní podmínky</h4>
                  {botData.isProtected ? (
                    <p className="text-sm text-slate-500 italic">Ověřte manuálně v sekci vpravo.</p>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      <li>{botData.terms.tcUrlFound ? '✅' : '⚠️'} Odkaz nalezen</li>
                      <li>{botData.terms.has14DayRule ? '✅' : '❌'} 14denní lhůta na vrácení</li>
                    </ul>
                  )}
                </div>
              </div>

              <div className="space-y-6">
                <h3 className="text-xl font-bold text-purple-400 flex items-center gap-2"><span>🧑‍⚖️</span> Expertní ověření</h3>
                
                <label className={`flex items-start gap-4 p-6 rounded-xl border transition-colors cursor-pointer ${(botData.platform.isShoptet && botData.cookies.shoptetHasReject) || (botData.platform.isUsercentrics && botData.cookies.ucHasReject) || (botData.platform.isUpgates && botData.cookies.upgatesHasReject) || (botData.platform.isWooCommerce && botData.cookies.wooHasReject) ? 'bg-emerald-950/20 border-emerald-900/50' : 'bg-slate-900 border-slate-800 hover:bg-slate-800/50'}`}>
                  <div className="pt-1">
                    <input type="checkbox" className="w-5 h-5 rounded border-slate-600 text-purple-600 focus:ring-purple-500 bg-slate-950" checked={manualChecks.cookiesRejectBtn} onChange={() => toggleCheck('cookiesRejectBtn')} />
                  </div>
                  <div>
                    <h4 className="font-bold text-white mb-1">Pillar 1: Cookie Opt-Out</h4>
                    {botData.isProtected ? (
                        <p className="text-sm text-slate-400">Obsahuje Cookie lišta jasné tlačítko "Odmítnout vše"?</p>
                    ) : botData.platform.isShoptet ? (
                      <p className="text-sm text-emerald-400 font-bold">
                        {botData.cookies.shoptetHasReject ? '✅ Shoptet nativně obsahuje tlačítko Odmítnout.' : '❌ Shoptet lišta nalezena, ale chybí tlačítko Odmítnout.'}
                      </p>
                    ) : botData.platform.isUpgates ? (
                      <p className="text-sm text-orange-400 font-bold">
                        {botData.cookies.upgatesHasReject ? '✅ Upgates nativně obsahuje tlačítko Nesouhlasím.' : '❌ Upgates lišta nalezena, ale chybí jasné tlačítko pro nesouhlas.'}
                      </p>
                    ) : botData.platform.isWooCommerce ? (
                      <p className="text-sm text-purple-400 font-bold">
                        {botData.cookies.wooHasReject ? '✅ WooCommerce / WP lišta obsahuje tlačítko Odmítnout.' : '❌ WooCommerce lišta detekována, ale zřejmě chybí tlačítko Odmítnout.'}
                      </p>
                    ) : botData.platform.isUsercentrics ? (
                       <p className="text-sm text-blue-400 font-bold">
                        {botData.cookies.ucHasReject ? '✅ Profi CMP (Usercentrics) obsahuje tlačítko Odmítnout.' : '❌ Usercentrics nalezeno, ale tlačítko k zamítnutí chybí.'}
                      </p>
                    ) : (
                      <p className="text-sm text-slate-400">Obsahuje Cookie lišta stejně jasné tlačítko "Odmítnout vše"?</p>
                    )}
                  </div>
                </label>

                <label className="flex items-start gap-4 p-6 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer hover:bg-slate-800/50 transition-colors">
                  <div className="pt-1">
                    <input type="checkbox" className="w-5 h-5 rounded border-slate-600 text-purple-600 bg-slate-950" checked={manualChecks.checkoutObligation} onChange={() => toggleCheck('checkoutObligation')} />
                  </div>
                  <div>
                    <h4 className="font-bold text-white mb-1">Pillar 2: Tlačítko v košíku</h4>
                    <p className="text-sm text-slate-400">Zní text finálního tlačítka "Objednávka zavazující k platbě"?</p>
                  </div>
                </label>

                <label className="flex items-start gap-4 p-6 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer hover:bg-slate-800/50 transition-colors">
                  <div className="pt-1">
                    <input type="checkbox" className="w-5 h-5 rounded border-slate-600 text-purple-600 bg-slate-950" checked={manualChecks.omnibusPricing} onChange={() => toggleCheck('omnibusPricing')} />
                  </div>
                  <div>
                    <h4 className="font-bold text-white mb-1">Pillar 3: Slevy (Omnibus)</h4>
                    <p className="text-sm text-slate-400">Je u slev uvedena nejnižší cena za posledních 30 dnů?</p>
                  </div>
                </label>

                {botData.isProtected && (
                  <>
                    <label className="flex items-start gap-4 p-6 rounded-xl bg-slate-900 border border-orange-800/30 cursor-pointer hover:bg-slate-800/50 transition-colors">
                      <div className="pt-1">
                        <input type="checkbox" className="w-5 h-5 rounded border-slate-600 text-purple-600 bg-slate-950" checked={manualChecks.legalNotice} onChange={() => toggleCheck('legalNotice')} />
                      </div>
                      <div>
                        <h4 className="font-bold text-white mb-1">Pillar 4: Provozovatel (Manuálně)</h4>
                        <p className="text-sm text-slate-400">Jsou na webu jasně dohledatelné údaje IČO, DIČ a e-mail?</p>
                      </div>
                    </label>

                    <label className="flex items-start gap-4 p-6 rounded-xl bg-slate-900 border border-orange-800/30 cursor-pointer hover:bg-slate-800/50 transition-colors">
                      <div className="pt-1">
                        <input type="checkbox" className="w-5 h-5 rounded border-slate-600 text-purple-600 bg-slate-950" checked={manualChecks.terms14Days} onChange={() => toggleCheck('terms14Days')} />
                      </div>
                      <div>
                        <h4 className="font-bold text-white mb-1">Pillar 5: Obchodní podmínky (Manuálně)</h4>
                        <p className="text-sm text-slate-400">Informují VOP o možnosti odstoupení od smlouvy do 14 dnů?</p>
                      </div>
                    </label>
                  </>
                )}

              </div>

            </div>
          </div>
        )}

      </div>
    </div>
  )
}
