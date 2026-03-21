'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import FeedUploader from './components/FeedUploader';
import HealthDashboard from './components/HealthDashboard';
import { FeedParser } from './lib/feedParser';
import { FeedAnalyzer } from './lib/feedAnalyzer';
import { ProductFeedItem, FeedHealthReport, ProductDistribution, TitleAnalysis } from './lib/feedTypes';

// Vytvoříme vnitřní komponentu, která má přístup k URL parametrům
function AnalyzerContent() {
  const [products, setProducts] = useState<ProductFeedItem[]>([]);
  const [health, setHealth] = useState<FeedHealthReport | null>(null);
  const [distribution, setDistribution] = useState<ProductDistribution | null>(null);
  const [titleAnalysis, setTitleAnalysis] = useState<TitleAnalysis | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string>('');

  const searchParams = useSearchParams();
  const urlFromQuery = searchParams.get('url');

  const handleFileSelect = async (input: File | string) => {
    setError('');
    setIsProcessing(true);
    setProducts([]);
    setHealth(null);
    setDistribution(null);
    setTitleAnalysis(null);

    try {
      const parser = new FeedParser();
      const parsedProducts = await parser.parse(input);
      
      if (parsedProducts.length === 0) {
        throw new Error('No products found in feed');
      }

      setProducts(parsedProducts);

      const analyzer = new FeedAnalyzer();
      const healthReport = analyzer.analyze(parsedProducts);
      const dist = analyzer.analyzeDistribution(parsedProducts);
      const titles = analyzer.analyzeTitles(parsedProducts);

      setHealth(healthReport);
      setDistribution(dist);
      setTitleAnalysis(titles);

    } catch (err: any) {
      console.error('Error processing feed:', err);
      setError(err.message || 'Failed to process feed');
    } finally {
      setIsProcessing(false);
    }
  };

  // 🕵️‍♂️ AUTO-DETEKCE URL Z ADMINU
  useEffect(() => {
    if (urlFromQuery && !isProcessing && !health) {
      console.log("Detekováno URL z adminu, spouštím analýzu:", urlFromQuery);
      handleFileSelect(urlFromQuery);
    }
  }, [urlFromQuery]);

  return (
    <>
        {/* Header */}
        <div className="text-center mb-12">
          <h1 className="text-5xl font-black text-white mb-4 bg-gradient-to-r from-blue-400 to-purple-400 bg-clip-text text-transparent">
            Feed Analyzer MVP
          </h1>
          <p className="text-xl text-slate-400">
            Analyze your product feed health and get actionable optimization recommendations
          </p>
        </div>

        {/* Uploader - předáme mu urlFromQuery, aby věděl, co má v poli zobrazit */}
        <FeedUploader 
          onFileSelect={handleFileSelect} 
          isProcessing={isProcessing} 
          initialUrl={urlFromQuery || ''} 
        />

        {/* Error Message */}
        {error && (
          <div className="bg-red-950/20 border border-red-900/50 rounded-2xl p-6">
            <div className="flex items-start gap-3">
              <span className="text-3xl">❌</span>
              <div>
                <h3 className="font-bold text-red-400 mb-2">Processing Error</h3>
                <p className="text-red-300">{error}</p>
              </div>
            </div>
          </div>
        )}

        {/* Results */}
        {health && distribution && titleAnalysis && (
          <HealthDashboard 
            health={health} 
            distribution={distribution} 
            titleAnalysis={titleAnalysis}
          />
        )}

        {/* Footer Info */}
        {!health && !isProcessing && !error && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
            <h2 className="text-xl font-bold text-white mb-4">🚀 What This Tool Analyzes</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="p-4 bg-slate-800/50 rounded-lg">
                <div className="text-2xl mb-2">🏥</div>
                <h3 className="font-bold text-white mb-2">Feed Health</h3>
                <p className="text-sm text-slate-400">
                  Missing attributes, quality issues, GMC compliance
                </p>
              </div>
              <div className="p-4 bg-slate-800/50 rounded-lg">
                <div className="text-2xl mb-2">📊</div>
                <h3 className="font-bold text-white mb-2">Distribution</h3>
                <p className="text-sm text-slate-400">
                  Category breakdown, brand analysis, price ranges
                </p>
              </div>
              <div className="p-4 bg-slate-800/50 rounded-lg">
                <div className="text-2xl mb-2">💡</div>
                <h3 className="font-bold text-white mb-2">Recommendations</h3>
                <p className="text-sm text-slate-400">
                  Prioritized action items with revenue impact estimates
                </p>
              </div>
            </div>

            <div className="mt-8 pt-6 border-t border-slate-800">
              <h3 className="text-sm font-bold text-slate-400 uppercase mb-3">Example Feed URLs for Testing</h3>
              <div className="space-y-2 text-sm">
                <div className="font-mono text-blue-400">
                  https://example.com/products.xml
                </div>
                <div className="font-mono text-blue-400">
                  https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/export?format=csv
                </div>
                <p className="text-xs text-slate-500 mt-3">
                  💡 Make sure your feed URL is publicly accessible (no authentication required)
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
