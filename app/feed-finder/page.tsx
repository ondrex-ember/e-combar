"use client";

import { useState, useRef, useEffect } from 'react';

type FeedResult = { url: string; source: string; contentType: string; };

export default function FeedFinderPage() {
    const [url, setUrl] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [results, setResults] = useState<FeedResult[]>([]);
    const [logs, setLogs] = useState<string[]>([]);
    
    // Nový state pro rychlost skenování (výchozí je bezpečný Stealth)
    const [scanSpeed, setScanSpeed] = useState<'stealth' | 'fast'>('stealth');
    
    // State pro manuální vložení feedu
    const [manualFeedUrl, setManualFeedUrl] = useState('');
    const [isSavingManual, setIsSavingManual] = useState(false);
    
    const logsEndRef = useRef<HTMLDivElement>(null);
    const stopScanRef = useRef<boolean>(false);

    useEffect(() => {
        if (logsEndRef.current) {
            logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
        }
    }, [logs]);

    const addLog = (message: string) => {
        setLogs(prev => [...prev, message]);
    };

    const stopScanner = () => {
        stopScanRef.current = true;
        addLog(`[SYSTEM] 🛑 Zastavuji skenování...`);
    };

    const generatePaths = () => {
        const brands = ['heureka', 'zbozi', 'google', 'google-shopping', 'meta', 'glami', 'favi', 'srovnanicen', 'modio', 'homago', 'biano', 'alza', 'kaufland', 'allegro'];
        const langs = ['cz', 'sk', 'en', 'de', 'pl', 'hu', 'ro'];
        const separators = ['-', '_', ''];
        let paths = ['/sitemap.xml', '/products.xml', '/export.xml', '/shoptet.xml', '/feed.xml', '/feeds.xml', '/products.csv', '/export.csv', '/google.xml', '/heureka.xml', '/zbozi.xml'];

        brands.forEach(b => {
            paths.push(`/${b}.xml`);
            langs.forEach(l => {
                separators.forEach(s => {
                    paths.push(`/${b}${s}${l}.xml`);
                });
            });
        });
        return [...new Set(paths)];
    };

    const runScanner = async () => {
        if (!url) return;
        setIsLoading(true);
        let targetUrl = url;
        if (!targetUrl.startsWith('http')) {
            targetUrl = 'https://' + targetUrl;
        }
        if (targetUrl.endsWith('/')) {
            targetUrl = targetUrl.slice(0, -1);
        }

        stopScanRef.current = false;
        setResults([]);
        setLogs([]);
        
        // Nastavení parametrů podle zvoleného režimu
        const batchSize = scanSpeed === 'fast' ? 3 : 1;
        const delayMs = scanSpeed === 'fast' ? 100 : 600;
        const modeName = scanSpeed === 'fast' ? '🚀 Rychlý (Kulomet)' : '🥷 Stealth (Bezpečný)';
        
        addLog(`[SYSTEM] Inicializace skeneru pro: ${targetUrl}`);
        addLog(`[SYSTEM] Zvolený režim: ${modeName}`);

        // 🕵️ FÁZE 1: OSINT Analýza (robots.txt & zdrojový kód)
        addLog(`[SYSTEM] Fáze 1: OSINT Analýza (robots.txt & HTML DOM)...`);
        try {
            const osintRes = await fetch(`/api/osint-scan?url=${encodeURIComponent(targetUrl)}`);
            const osintData = await osintRes.json();
            
            if (osintData.links && osintData.links.length > 0) {
                for (const link of osintData.links) {
                    if (stopScanRef.current) break;
                    
                    const verifyRes = await fetch(`/api/check-url?url=${encodeURIComponent(link)}`);
                    const verifyData = await verifyRes.json();

                    if (verifyData.isLive) {
                        addLog(`[🕵️ OSINT NÁLEZ] Extrahováno ze zdroje: ${link}`);
                        setResults(prev => [...prev, { url: link, source: 'OSINT', contentType: verifyData.contentType }]);
                        
                        fetch('/api/save-feed', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ domain: targetUrl, feed_url: link, content_type: verifyData.contentType })
                        }).catch(() => {});
                    }
                }
            } else {
                addLog(`[SKIP] OSINT nenašel žádné viditelné stopy.`);
            }
        } catch (e) {
            addLog(`[FAIL] OSINT analýza selhala. API endpoint chybí nebo neodpověděl.`);
        }

        // 💥 FÁZE 2: Brute-force (Slovníkový útok)
        addLog(`[SYSTEM] Fáze 2: Hluboký sken (Brute-force) standardních cest...`);
        const pathsToCheck = generatePaths();
        
        for (let i = 0; i < pathsToCheck.length; i += batchSize) {
            if (stopScanRef.current) break;

            const batch = pathsToCheck.slice(i, i + batchSize);
            await Promise.all(batch.map(async (path) => {
                const fullUrl = targetUrl + path;
                try {
                    const res = await fetch(`/api/check-url?url=${encodeURIComponent(fullUrl)}`);
                    const data = await res.json();
                    
                    if (data.isLive) {
                        setResults(prev => {
                            if (!prev.some(p => p.url === fullUrl)) {
                                addLog(`[🔥 ÚLOVĚK] Nalezeno slovníkovým útokem: ${path}`);
                                fetch('/api/save-feed', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ domain: targetUrl, feed_url: fullUrl, content_type: data.contentType })
                                }).catch(() => {});
                                return [...prev, { url: fullUrl, source: 'Combinator', contentType: data.contentType }];
                            }
                            return prev;
                        });
                    } else if (data.status === 200) {
                        addLog(`[⚠️ SOFT 404] ${path} (Vrátil 200, ale je to web)`);
                    } else {
                        addLog(`[SKIP] ${path} -> ${data.status || '404'}`);
                    }
                } catch (e) {
                    addLog(`[FAIL] ${path} (Server Error)`);
                }
            }));
            
            // Aplikace zpoždění podle zvoleného režimu
            await new Promise(r => setTimeout(r, delayMs));
        }

        addLog(`[SYSTEM] Hotovo.`);
        setIsLoading(false);
    };

    const saveManualFeed = async () => {
        if (!manualFeedUrl) return;
        setIsSavingManual(true);
        
        let finalUrl = manualFeedUrl.trim();
        if (!finalUrl.startsWith('http')) {
            finalUrl = 'https://' + finalUrl;
        }

        try {
            const urlObj = new URL(finalUrl);
            const domain = `${urlObj.protocol}//${urlObj.hostname}`;
            const contentType = finalUrl.toLowerCase().endsWith('.csv') ? 'text/csv' : 'application/xml';

            await fetch('/api/save-feed', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ domain: domain, feed_url: finalUrl, content_type: contentType })
            });

            setResults(prev => [{ url: finalUrl, source: 'Manual', contentType: 'Manuální vstup' }, ...prev]);
            addLog(`[💾 ULOŽENO] Manuálně přidán feed: ${finalUrl}`);
            setManualFeedUrl(''); 
        } catch (error) {
            addLog(`[❌ CHYBA] Neplatná URL nebo chyba uložení: ${manualFeedUrl}`);
        } finally {
            setIsSavingManual(false);
        }
    };

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 p-8 max-w-7xl mx-auto font-inter mt-16 text-slate-900">
            {/* LEVÝ PANEL - TEXTY */}
            <div>
                <h1 className="text-4xl font-extrabold mb-4 text-slate-900 tracking-tight">Otevřené XML Feedy: Zlatý důl e-commerce.</h1>
                <p className="text-lg text-slate-700 leading-relaxed">
                    E-shopy z celého světa exportují své kompletní produktové portfolio, ceny, marže a skladové dostupnosti do XML/CSV feedů, které odesílají do srovnávačů jako Heureka, Zboží.cz, Google Nákupy atd.
                </p>
                <div className="mt-6 p-6 bg-slate-100 rounded-lg border-l-4 border-slate-900 shadow-sm">
                    <p className="text-slate-800 font-semibold mb-2">Jak vzniká zranitelnost?</p>
                    <p className="text-slate-600">
                        Většina menších a středních e-shopů tyto exportní URL adresy nijak nechrání tokenem ani heslem. Každý, kdo tuto URL odhalí, má přístup k "živému ceníku" a interním informacím e-shopu. Náš skener nejprve provádí tichou OSINT analýzu kódu e-shopu a následně používá slovníkový útok.
                    </p>
                </div>
                
                <h3 className="mt-8 text-xl font-bold text-slate-900 mb-2">Pokročilé (Dorking)</h3>
                <div className="bg-slate-900 text-green-400 font-mono p-4 rounded-lg text-sm shadow-md">
                    <div>site:*.cz inurl:heureka filetype:xml</div>
                    <div>site:*.sk inurl:zbozi filetype:xml</div>
                    <div>inurl:google-shopping filetype:xml</div>
                </div>
                <p className="mt-2 text-slate-600 text-sm">Využití pokročilých operátorů vyhledávače Google v případě, že automatizovaný sken selže.</p>

                <div className="mt-8 bg-yellow-50 border-l-4 border-yellow-400 p-4 text-sm text-slate-700">
                    <strong>Bezpečnostní riziko:</strong> Pokud feed není chráněn tokenem, kdokoliv může sledovat vaše ceny a skladové zásoby v reálném čase.
                </div>
            </div>

            {/* PRAVÝ PANEL - APLIKACE */}
            <div className="bg-slate-900 text-white p-8 rounded-xl shadow-lg h-fit sticky top-8 flex flex-col gap-4">
                <h2 className="text-2xl font-bold text-green-400">e-combar | Feed Scanner</h2>
                
                <input 
                    type="text" 
                    placeholder="Zadejte doménu (např. rohlik.cz)" 
                    className="p-4 bg-white rounded-lg text-slate-900 outline-none w-full font-medium"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && !isLoading && runScanner()}
                />

                {/* PŘEPÍNAČ REŽIMU */}
                <div className="flex gap-2 bg-slate-800 p-1 rounded-lg">
                    <button 
                        onClick={() => setScanSpeed('stealth')}
                        disabled={isLoading}
                        className={`flex-1 py-2 px-4 rounded-md text-sm font-bold transition-all ${
                            scanSpeed === 'stealth' ? 'bg-purple-600 text-white shadow-md' : 'text-slate-400 hover:text-white'
                        }`}
                    >
                        🥷 Stealth (Bezpečný)
                    </button>
                    <button 
                        onClick={() => setScanSpeed('fast')}
                        disabled={isLoading}
                        className={`flex-1 py-2 px-4 rounded-md text-sm font-bold transition-all ${
                            scanSpeed === 'fast' ? 'bg-orange-500 text-white shadow-md' : 'text-slate-400 hover:text-white'
                        }`}
                    >
                        🚀 Rychlý (Kulomet)
                    </button>
                </div>
                
                <div className="flex gap-4">
                    <button onClick={runScanner} disabled={isLoading} className="flex-1 p-4 bg-green-400 text-slate-900 font-bold rounded-lg hover:bg-green-500 disabled:bg-slate-700">
                        {isLoading ? 'Pracuji...' : 'Spustit automatický sken'}
                    </button>
                    {isLoading && (
                        <button onClick={stopScanner} className="p-4 bg-red-500 text-white font-bold rounded-lg hover:bg-red-600">STOP</button>
                    )}
                </div>

                {/* MANUÁLNÍ ULOŽENÍ FEEDU */}
                <div className="mt-4 pt-4 border-t border-slate-700">
                    <h3 className="text-sm font-semibold text-slate-400 mb-2 uppercase tracking-wider">Máte přímou URL feedu?</h3>
                    <div className="flex gap-2">
                        <input 
                            type="text" 
                            placeholder="https://eshop.cz/feed.xml" 
                            className="p-3 bg-slate-800 border border-slate-700 rounded-lg text-white outline-none w-full text-sm focus:border-blue-500"
                            value={manualFeedUrl}
                            onChange={(e) => setManualFeedUrl(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && !isSavingManual && saveManualFeed()}
                        />
                        <button 
                            onClick={saveManualFeed} 
                            disabled={isSavingManual || !manualFeedUrl} 
                            className="px-4 py-3 bg-blue-500 text-white text-sm font-bold rounded-lg hover:bg-blue-600 disabled:bg-slate-700 disabled:text-slate-500 whitespace-nowrap transition-colors"
                        >
                            {isSavingManual ? 'Ukládám...' : 'Uložit feed'}
                        </button>
                    </div>
                </div>

                {logs.length > 0 && (
                    <div className="mt-4 bg-black border border-green-900 p-4 rounded-lg h-72 overflow-y-auto font-mono text-sm text-green-500 shadow-inner">
                        {logs.map((log, idx) => (
                            <div key={idx} className={
                                log.includes('ÚLOVĚK') ? 'text-yellow-400 font-bold py-1' : 
                                log.includes('OSINT NÁLEZ') ? 'text-purple-400 font-bold py-1' :
                                log.includes('ULOŽENO') ? 'text-blue-400 font-bold py-1' :
                                log.includes('SOFT 404') ? 'text-orange-400 py-0.5' :
                                log.includes('🛑') || log.includes('CHYBA') ? 'text-red-400' : 'opacity-70'
                            }>
                                {log}
                            </div>
                        ))}
                        <div ref={logsEndRef} />
                    </div>
                )}

                {results.length > 0 && (
                    <div className="mt-4 space-y-4">
                        <h3 className="text-xl text-green-400 border-b border-green-900 pb-2">Nalezené feedy:</h3>
                        {results.map((item, idx) => {
                            let borderColor = 'border-slate-400';
                            if (item.source === 'Manual') borderColor = 'border-blue-500';
                            if (item.source === 'OSINT') borderColor = 'border-purple-500';
                            if (item.source === 'Combinator') borderColor = 'border-yellow-400';

                            return (
                                <div key={idx} className={`bg-white/5 p-4 rounded-lg border-l-4 flex flex-col gap-1 ${borderColor}`}>
                                    <div className="flex justify-between items-start">
                                        <a href={item.url} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline break-all font-semibold pr-4">
                                            {item.url}
                                        </a>
                                        <span className={`text-[10px] font-bold px-2 py-1 rounded-sm uppercase tracking-wider bg-black/50 ${
                                            item.source === 'OSINT' ? 'text-purple-400' : 
                                            item.source === 'Manual' ? 'text-blue-400' : 'text-yellow-400'
                                        }`}>
                                            {item.source}
                                        </span>
                                    </div>
                                    <span className="text-xs text-slate-400 uppercase tracking-widest mt-1">{item.contentType || 'Neznámý formát'}</span>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
