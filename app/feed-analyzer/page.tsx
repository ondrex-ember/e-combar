"use client";

import { useState, useRef, useEffect } from 'react';

type FeedResult = { url: string; source: string; contentType: string; };

export default function FeedFinderPage() {
    const [url, setUrl] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [results, setResults] = useState<FeedResult[]>([]);
    const [logs, setLogs] = useState<string[]>([]);
    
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
        let paths = ['/sitemap.xml', '/products.xml', '/export.xml', '/shoptet/heureka.xml'];
        
        brands.forEach(b => {
            paths.push(`/${b}.xml`);
            langs.forEach(l => separators.forEach(s => paths.push(`/${b}${s}${l}.xml`)));
        });
        return [...new Set(paths)];
    };

    const runScanner = async () => {
        let targetUrl = url.trim();
        if (!targetUrl) return;
        if (!targetUrl.startsWith('http')) targetUrl = 'https://' + targetUrl;
        targetUrl = targetUrl.replace(/\/$/, "");

        setIsLoading(true);
        stopScanRef.current = false;
        setResults([]);
        setLogs([]);
        addLog(`[SYSTEM] Inicializace skeneru pro: ${targetUrl}`);

        const pathsToCheck = generatePaths();
        addLog(`[SYSTEM] Vygenerováno ${pathsToCheck.length} cest.`);

        const batchSize = 3; // Sníženo pro větší nenápadnost
        
        for (let i = 0; i < pathsToCheck.length; i += batchSize) {
            if (stopScanRef.current) break;

            const batch = pathsToCheck.slice(i, i + batchSize);
            await Promise.all(batch.map(async (path) => {
                const fullUrl = targetUrl + path;
                try {
                    const res = await fetch(`/api/check-url?url=${encodeURIComponent(fullUrl)}`);
                    const data = await res.json();
                    
                    if (data.isLive) {
                        addLog(`[🔥 ÚLOVĚK] Nalezen: ${path}`);
                        setResults(prev => [...prev, { url: fullUrl, source: 'Combinator', contentType: data.contentType }]);
                        
                        // Uložení do DB
                        fetch('/api/save-feed', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ domain: targetUrl, feed_url: fullUrl, content_type: data.contentType })
                        }).catch(() => {});
                    } else {
                        addLog(`[SKIP] ${path} -> ${data.status || '404'}`);
                    }
                } catch (e) {
                    addLog(`[FAIL] ${path} (Server Error)`);
                }
            }));
            // Pauza mezi dávkami pro plynulost
            await new Promise(r => setTimeout(r, 100));
        }

        addLog(`[SYSTEM] Hotovo.`);
        setIsLoading(false);
    };

    return (
        <div className="max-w-7xl mx-auto p-8 grid grid-cols-1 lg:grid-cols-2 gap-10 bg-slate-50 min-h-screen text-slate-800">
            {/* LEVÝ PANEL - VRÁCENÉ TEXTY */}
            <div className="bg-white p-8 rounded-xl shadow-sm border border-slate-100 h-fit">
                <h1 className="text-3xl font-bold mb-4 text-slate-900">🕵️‍♂️ Jak se hledají skryté XML feedy?</h1>
                <p className="mb-6 text-slate-600">
                    E-shopy potřebují datové feedy k distribuci produktů do srovnávačů cen. Tyto soubory často leží na veřejných a předvídatelných adresách, které náš nástroj automaticky testuje.
                </p>

                <div className="bg-slate-50 p-5 rounded-lg border border-slate-200 mb-6">
                    <h3 className="text-lg font-bold text-slate-800 mb-2">Podporované platformy</h3>
                    <div className="flex flex-wrap gap-2">
                        {['Heureka', 'Zboží.cz', 'Google Shopping', 'Meta', 'Glami', 'Favi', 'Srovnáme.cz', 'Biano', 'Kaufland', 'Alza'].map(tag => (
                            <span key={tag} className="text-xs font-semibold bg-white border border-slate-300 text-slate-700 px-2 py-1 rounded-md">{tag}</span>
                        ))}
                    </div>
                </div>

                <h3 className="text-xl font-semibold text-blue-600 mt-6 border-b pb-2">1. "Zlatá klasika"</h3>
                <p className="mt-2 text-slate-600 text-sm italic">Hádání adresy podle typu e-shopu (Shoptet, WooCommerce atd.).</p>

                <h3 className="text-xl font-semibold text-blue-600 mt-6 border-b pb-2">2. Soubor robots.txt</h3>
                <p className="mt-2 text-slate-600 text-sm">Průzkum souboru, který určuje pravidla pro roboty.</p>

                <h3 className="text-xl font-semibold text-blue-600 mt-6 border-b pb-2">3. Google Dorking</h3>
                <p className="mt-2 text-slate-600 text-sm">Využití pokročilých operátorů vyhledávače Google.</p>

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
                
                <div className="flex gap-4">
                    <button onClick={runScanner} disabled={isLoading} className="flex-1 p-4 bg-green-400 text-slate-900 font-bold rounded-lg hover:bg-green-500 disabled:bg-slate-700">
                        {isLoading ? 'Pracuji...' : 'Spustit automatický sken'}
                    </button>
                    {isLoading && (
                        <button onClick={stopScanner} className="p-4 bg-red-500 text-white font-bold rounded-lg hover:bg-red-600">STOP</button>
                    )}
                </div>

                {logs.length > 0 && (
                    <div className="mt-4 bg-black border border-green-900 p-4 rounded-lg h-72 overflow-y-auto font-mono text-sm text-green-500 shadow-inner">
                        {logs.map((log, idx) => (
                            <div key={idx} className={log.includes('ÚLOVĚK') ? 'text-yellow-400 font-bold py-1' : log.includes('🛑') ? 'text-red-400' : 'opacity-70'}>
                                {log}
                            </div>
                        ))}
                        <div ref={logsEndRef} />
                    </div>
                )}

                {results.length > 0 && (
                    <div className="mt-4 space-y-4">
                        <h3 className="text-xl text-green-400 border-b border-green-900 pb-2">Nalezené feedy:</h3>
                        {results.map((item, idx) => (
                            <div key={idx} className="bg-white/5 p-4 rounded-lg border-l-4 border-yellow-400">
                                <a href={item.url} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline break-all font-semibold">{item.url}</a>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
