"use client";

import { useState } from 'react';

type FeedResult = {
    url: string;
    source: string;
    contentType: string;
};

export default function FeedFinderPage() {
    const [url, setUrl] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [results, setResults] = useState<FeedResult[] | null>(null);
    const [error, setError] = useState('');

    const runScanner = async () => {
        if (!url.trim()) return;
        setIsLoading(true);
        setError('');
        setResults(null);

        try {
            const res = await fetch(`/api/scan-feeds?url=${encodeURIComponent(url)}`);
            if (!res.ok) throw new Error('Chyba při komunikaci se serverem.');
            const data = await res.json();
            setResults(data);
        } catch (err: any) {
            setError(err.message);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="max-w-7xl mx-auto p-8 grid grid-cols-1 lg:grid-cols-2 gap-10 bg-slate-50 min-h-screen text-slate-800">
            {/* Levý sloupec: Teorie a Edukace */}
            <div className="bg-white p-8 rounded-xl shadow-sm border border-slate-100">
                <h1 className="text-3xl font-bold mb-4">🕵️‍♂️ Jak se hledají skryté XML feedy?</h1>
                <p className="mb-6 text-slate-600">
                    E-shopy potřebují XML feedy k distribuci produktů do srovnávačů. Protože je potřebují číst roboti, často leží na veřejných a předvídatelných adresách.
                </p>

                <h3 className="text-xl font-semibold text-blue-600 mt-8 border-b pb-2">1. "Zlatá klasika" (Hádání adresy)</h3>
                <p className="mt-2 text-slate-600">Většina e-shopových řešení generuje feedy na standardní adresy. Často stačí zkusit:</p>
                <ul className="list-disc pl-5 mt-2 text-slate-600 space-y-1">
                    <li><code className="bg-slate-100 text-pink-600 px-1 py-0.5 rounded">/heureka.xml</code> nebo <code className="bg-slate-100 text-pink-600 px-1 py-0.5 rounded">/zbozi.xml</code></li>
                    <li><code className="bg-slate-100 text-pink-600 px-1 py-0.5 rounded">/google.xml</code></li>
                    <li><code className="bg-slate-100 text-pink-600 px-1 py-0.5 rounded">/feed/google</code> (WooCommerce)</li>
                </ul>

                <h3 className="text-xl font-semibold text-blue-600 mt-8 border-b pb-2">2. Soubor robots.txt (Práskač)</h3>
                <p className="mt-2 text-slate-600">
                    Tento soubor říká vyhledávačům, kam smí. Majitelé tam často vkládají přímo cesty k XML feedům. Zkuste <code className="bg-slate-100 text-pink-600 px-1 py-0.5 rounded">/robots.txt</code>.
                </p>

                <h3 className="text-xl font-semibold text-blue-600 mt-8 border-b pb-2">3. Google Dorking</h3>
                <p className="mt-2 text-slate-600">
                    Donuťte Google najít zaindexované XML soubory:<br />
                    <code className="bg-slate-100 text-pink-600 px-1 py-0.5 rounded mt-1 block w-fit">site:domena.cz filetype:xml</code>
                </p>

                <div className="mt-8 bg-yellow-50 border-l-4 border-yellow-400 p-4 text-sm text-slate-700">
                    <strong>Proč je to důležité?</strong> XML feed je v podstatě "otevřená databáze". Pokud e-shop feed nezabezpečí (např. unikátním tokenem), kdokoli si může stáhnout kompletní ceník a sledovat strategii e-shopu v reálném čase.
                </div>
            </div>

            {/* Pravý sloupec: Aplikace */}
            <div className="bg-slate-900 text-white p-8 rounded-xl shadow-lg h-fit sticky top-8">
                <h2 className="text-2xl font-bold text-green-400 mb-2">e-combar | Feed Scanner</h2>
                <p className="text-slate-300 mb-6">
                    Nástroj automaticky provede "Zlatou klasiku", propátrá robots.txt a otestuje stovky kombinací jazyků, regionů a platforem.
                </p>

                <div className="flex flex-col gap-4">
                   <input 
                        type="text" 
                        placeholder="Zadejte doménu (např. alza.cz)" 
                        className="p-4 bg-white rounded-lg text-slate-900 border-none outline-none focus:ring-2 focus:ring-green-400 w-full"
                        value={url}
                        onChange={(e) => setUrl(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && runScanner()}
                        />
                    <button 
                        onClick={runScanner} 
                        disabled={isLoading}
                        className="p-4 bg-green-400 text-slate-900 font-bold rounded-lg hover:bg-green-500 transition-colors disabled:bg-slate-700 disabled:text-slate-400"
                    >
                        {isLoading ? 'Skenuji web...' : 'Spustit automatický sken'}
                    </button>
                </div>

                {isLoading && (
                    <div className="mt-6 p-4 bg-white/5 border border-white/10 rounded-lg text-sm text-slate-300 flex items-center gap-3">
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                        Prohledávám web a testuji kombinace adres. To může zabrat několik vteřin...
                    </div>
                )}

                {error && (
                    <div className="mt-6 p-4 bg-red-500/10 border-l-4 border-red-500 text-red-400 rounded-r-lg">
                        {error}
                    </div>
                )}

                {results !== null && !isLoading && (
                    <div className="mt-8 space-y-4">
                        {results.length === 0 ? (
                            <div className="p-4 bg-green-500/10 border-l-4 border-green-500 text-green-400 rounded-r-lg">
                                Žádné veřejné feedy nenalezeny. Dobrá práce vývojářů e-shopu! 🛡️
                            </div>
                        ) : (
                            results.map((item, idx) => (
                                <div key={idx} className="bg-white/5 p-4 rounded-lg border-l-4 border-green-400">
                                    <a href={item.url} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline break-all font-semibold">
                                        {item.url}
                                    </a>
                                    <div className="flex gap-2 mt-2">
                                        <span className="text-[10px] font-bold uppercase tracking-wider bg-white/10 px-2 py-1 rounded">
                                            Zdroj: {item.source}
                                        </span>
                                        <span className="text-[10px] font-bold uppercase tracking-wider bg-white/10 px-2 py-1 rounded">
                                            Typ: {item.contentType?.split(';')[0]}
                                        </span>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
