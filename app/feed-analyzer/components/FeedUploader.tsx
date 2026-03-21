'use client';

import { useState } from 'react';

interface FeedUploaderProps {
  onFileSelect: (file: File | string) => void;
  isProcessing: boolean;
}

export default function FeedUploader({ onFileSelect, isProcessing }: FeedUploaderProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [inputType, setInputType] = useState<'file' | 'url'>('file');
  const [urlInput, setUrlInput] = useState('');

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);

    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      onFileSelect(files[0]);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      onFileSelect(files[0]);
    }
  };

  const handleURLSubmit = () => {
    if (urlInput.trim()) {
      onFileSelect(urlInput.trim());
      setUrlInput('');
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
      <h2 className="text-2xl font-bold text-white mb-4 flex items-center gap-2">
        <span className="text-3xl">📊</span> Feed Analyzer MVP
      </h2>
      <p className="text-slate-400 mb-6">
        Upload your product feed (XML, CSV, TSV) or provide a URL to analyze feed health and get optimization recommendations.
      </p>

      {/* Input Type Selector */}
      <div className="flex gap-2 mb-6">
        <button
          onClick={() => setInputType('file')}
          className={`px-4 py-2 rounded-lg font-medium transition-colors ${
            inputType === 'file'
              ? 'bg-blue-600 text-white'
              : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
          }`}
        >
          📁 Upload File
        </button>
        <button
          onClick={() => setInputType('url')}
          className={`px-4 py-2 rounded-lg font-medium transition-colors ${
            inputType === 'url'
              ? 'bg-blue-600 text-white'
              : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
          }`}
        >
          🔗 Feed URL
        </button>
      </div>

      {inputType === 'file' ? (
        // File Upload
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`border-2 border-dashed rounded-xl p-12 text-center transition-all ${
            isDragging
              ? 'border-blue-500 bg-blue-950/20'
              : 'border-slate-700 hover:border-slate-600 bg-slate-800/50'
          } ${isProcessing ? 'opacity-50 pointer-events-none' : ''}`}
        >
          <div className="text-6xl mb-4">📄</div>
          <p className="text-lg font-medium text-white mb-2">
            Drag & drop your feed file here
          </p>
          <p className="text-sm text-slate-400 mb-6">
            Supported formats: XML, CSV, TSV (max 100 MB)
          </p>
          <label className="inline-block px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg cursor-pointer transition-colors">
            Browse Files
            <input
              type="file"
              accept=".xml,.csv,.tsv,.txt"
              onChange={handleFileInput}
              className="hidden"
              disabled={isProcessing}
            />
          </label>
        </div>
      ) : (
        // URL Input
        <div className={`${isProcessing ? 'opacity-50 pointer-events-none' : ''}`}>
          <div className="flex gap-3">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && handleURLSubmit()}
              placeholder="https://example.com/feed.xml"
              className="flex-1 px-4 py-3 bg-slate-800 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              disabled={isProcessing}
            />
            <button
              onClick={handleURLSubmit}
              disabled={!urlInput.trim() || isProcessing}
              className="px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:cursor-not-allowed text-white font-medium rounded-lg transition-colors"
            >
              Fetch Feed
            </button>
          </div>
          <p className="text-xs text-slate-500 mt-2">
            💡 Supports: Direct XML/CSV URLs, Google Sheets (public), HTTPS endpoints
          </p>
        </div>
      )}

      {isProcessing && (
        <div className="mt-6 p-4 bg-blue-950/20 border border-blue-900/50 rounded-lg">
          <div className="flex items-center gap-3">
            <div className="animate-spin w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full"></div>
            <span className="text-blue-400 font-medium">Processing feed...</span>
          </div>
        </div>
      )}

      {/* Format Examples */}
      <div className="mt-8 pt-6 border-t border-slate-800">
        <h3 className="text-sm font-bold text-slate-400 uppercase mb-3">Supported Feed Formats</h3>
        <div className="grid grid-cols-3 gap-4 text-xs">
          <div className="bg-slate-800/50 p-3 rounded-lg">
            <div className="font-bold text-emerald-400 mb-1">XML (RSS)</div>
            <div className="text-slate-500">Google Shopping Feed</div>
          </div>
          <div className="bg-slate-800/50 p-3 rounded-lg">
            <div className="font-bold text-blue-400 mb-1">CSV</div>
            <div className="text-slate-500">Comma-separated values</div>
          </div>
          <div className="bg-slate-800/50 p-3 rounded-lg">
            <div className="font-bold text-purple-400 mb-1">TSV</div>
            <div className="text-slate-500">Tab-separated values</div>
          </div>
        </div>
      </div>
    </div>
  );
}
