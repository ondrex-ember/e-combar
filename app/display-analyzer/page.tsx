'use client';

import { useState } from 'react';

// ============================================
// TYPES
// ============================================

interface DisplayAdItem {
  adStatus: string;
  imageId: string;
  campaign: string;
  adGroup: string;
  impressions: number;
  clicks: number;
  ctr: number;
  cost: number;
  cpm: number;
  viewableImpressions: number;
  nonViewableImpressions: number;
  measurableImpressions: number;
  viewableRate: number;
  measurableRate: number;
  viewableCPM: number;
  conversions: number;
  device: 'Mobile' | 'PC' | 'Unknown';
  audienceType: 'RMK' | 'AKV' | 'Custom' | 'Other';
  bannerSize: string;
}

interface ReachOverview {
  totalImpressions: number;
  viewableImpressions: number;
  viewabilityRate: number;
  avgCPM: number;
  avgViewableCPM: number;
  totalClicks: number;
  avgCTR: number;
  totalCost: number;
  totalAds: number;
}

interface BannerSizePerformance {
  size: string;
  impressions: number;
  viewableImpressions: number;
  viewabilityRate: number;
  clicks: number;
  ctr: number;
  cpm: number;
  viewableCPM: number;
  cost: number;
  adCount: number;
}

interface ViewabilityBreakdown {
  viewable: number;
  nonViewable: number;
  measurable: number;
  nonMeasurable: number;
  viewableRate: number;
  measurableRate: number;
}

interface AudiencePerformance {
  audienceType: string;
  impressions: number;
  viewableImpressions: number;
  viewabilityRate: number;
  clicks: number;
  ctr: number;
  conversions: number;
  cost: number;
  cpm: number;
  adCount: number;
}

interface DevicePerformance {
  device: string;
  impressions: number;
  viewableImpressions: number;
  viewabilityRate: number;
  clicks: number;
  ctr: number;
  cost: number;
  cpm: number;
  adCount: number;
}

interface CampaignEfficiency {
  campaign: string;
  impressions: number;
  viewableImpressions: number;
  viewabilityRate: number;
  cpm: number;
  viewableCPM: number;
  clicks: number;
  ctr: number;
  cost: number;
  adCount: number;
}

interface DisplayAnalysisReport {
  overview: ReachOverview;
  bannerSizes: BannerSizePerformance[];
  viewability: ViewabilityBreakdown;
  audiences: AudiencePerformance[];
  devices: DevicePerformance[];
  campaigns: CampaignEfficiency[];
  dateRange: string;
}

// ============================================
// CSV PARSER
// ============================================

class DisplayCSVParser {
  parse(csvText: string): { ads: DisplayAdItem[], dateRange: string } {
    const lines = csvText.split('\n').filter(line => line.trim());
    
    if (lines.length < 3) {
      throw new Error('Invalid CSV format');
    }
    
    const dateRange = lines[1].replace(/"/g, '').trim();
    const headers = this.parseCSVLine(lines[2]);
    const colMap = this.createColumnMap(headers);
    
    const ads: DisplayAdItem[] = [];
    
    for (let i = 3; i < lines.length; i++) {
      try {
        const values = this.parseCSVLine(lines[i]);
        if (values.length < 50) continue;
        
        const ad = this.parseAdRow(values, colMap);
        ads.push(ad);
      } catch (error) {
        console.error(`Error parsing row ${i}:`, error);
      }
    }
    
    console.log(`✅ Parsed ${ads.length} display ads`);
    return { ads, dateRange };
  }

  private createColumnMap(headers: string[]): Record<string, number> {
    const map: Record<string, number> = {};
    
    headers.forEach((header, index) => {
      const normalized = header.trim().toLowerCase();
      
      if (normalized === 'image id') map.imageId = index;
      if (normalized === 'campaign') map.campaign = index;
      if (normalized === 'ad group') map.adGroup = index;
      if (normalized === 'impr.') map.impressions = index;
      if (normalized === 'clicks') map.clicks = index;
      if (normalized === 'ctr') map.ctr = index;
      if (normalized === 'cost') map.cost = index;
      if (normalized === 'avg. cpm') map.cpm = index;
      if (normalized === 'viewable impr.') map.viewableImpr = index;
      if (normalized === 'non-viewable impr.') map.nonViewableImpr = index;
      if (normalized === 'measurable impr.') map.measurableImpr = index;
      if (normalized === 'viewable rate') map.viewableRate = index;
      if (normalized === 'measurable rate') map.measurableRate = index;
      if (normalized === 'avg. viewable cpm') map.viewableCPM = index;
      if (normalized === 'conversions') map.conversions = index;
    });
    
    return map;
  }

  private parseAdRow(values: string[], colMap: Record<string, number>): DisplayAdItem {
    const imageId = values[colMap.imageId] || '';
    const campaign = values[colMap.campaign] || '';
    const adGroup = values[colMap.adGroup] || '';
    
    return {
      adStatus: '',
      imageId,
      campaign,
      adGroup,
      impressions: this.parseNumber(values[colMap.impressions]),
      clicks: this.parseNumber(values[colMap.clicks]),
      ctr: this.parsePercentage(values[colMap.ctr]),
      cost: this.parseNumber(values[colMap.cost]),
      cpm: this.parseNumber(values[colMap.cpm]),
      viewableImpressions: this.parseNumber(values[colMap.viewableImpr]),
      nonViewableImpressions: this.parseNumber(values[colMap.nonViewableImpr]),
      measurableImpressions: this.parseNumber(values[colMap.measurableImpr]),
      viewableRate: this.parsePercentage(values[colMap.viewableRate]),
      measurableRate: this.parsePercentage(values[colMap.measurableRate]),
      viewableCPM: this.parseNumber(values[colMap.viewableCPM]),
      conversions: this.parseNumber(values[colMap.conversions]),
      device: this.detectDevice(campaign, adGroup),
      audienceType: this.detectAudienceType(campaign, adGroup),
      bannerSize: this.extractBannerSize(imageId),
    };
  }

  private detectDevice(campaign: string, adGroup: string): 'Mobile' | 'PC' | 'Unknown' {
    const text = (campaign + ' ' + adGroup).toLowerCase();
    if (text.includes('mobile')) return 'Mobile';
    if (text.includes('pc') || text.includes('desktop')) return 'PC';
    return 'Unknown';
  }

  private detectAudienceType(campaign: string, adGroup: string): 'RMK' | 'AKV' | 'Custom' | 'Other' {
    const text = (campaign + ' ' + adGroup).toLowerCase();
    if (text.includes('rmk') || text.includes('remarketing')) return 'RMK';
    if (text.includes('akv') || text.includes('affinity')) return 'AKV';
    if (text.includes('custom audience')) return 'Custom';
    return 'Other';
  }

  private extractBannerSize(imageId: string): string {
    if (!imageId) return 'Unknown';
    const match = imageId.match(/(\d{2,4}x\d{2,4})/i);
    return match ? match[1] : 'Unknown';
  }

  private parseNumber(value: string): number {
    if (!value || value === '--' || value.trim() === '') return 0;
    const cleaned = value.replace(/"/g, '').replace(/,/g, '');
    const num = parseFloat(cleaned);
    return isNaN(num) ? 0 : num;
  }

  private parsePercentage(value: string): number {
    if (!value || value === '--' || value.trim() === '') return 0;
    const cleaned = value.replace('%', '').replace(/,/g, '').trim();
    const num = parseFloat(cleaned);
    return isNaN(num) ? 0 : num;
  }

  private parseCSVLine(line: string): string[] {
    const values: string[] = [];
    let current = '';
    let inQuotes = false;
    
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        values.push(current);
        current = '';
      } else {
        current += char;
      }
    }
    values.push(current);
    return values.map(v => v.trim());
  }
}

// ============================================
// ANALYZER
// ============================================

class DisplayAnalyzerEngine {
  analyze(ads: DisplayAdItem[], dateRange: string): DisplayAnalysisReport {
    return {
      overview: this.analyzeOverview(ads),
      bannerSizes: this.analyzeBannerSizes(ads),
      viewability: this.analyzeViewability(ads),
      audiences: this.analyzeAudiences(ads),
      devices: this.analyzeDevices(ads),
      campaigns: this.analyzeCampaigns(ads),
      dateRange,
    };
  }

  private analyzeOverview(ads: DisplayAdItem[]): ReachOverview {
    let totalImpr = 0, viewableImpr = 0, totalClicks = 0, totalCost = 0;

    ads.forEach(ad => {
      totalImpr += ad.impressions;
      viewableImpr += ad.viewableImpressions;
      totalClicks += ad.clicks;
      totalCost += ad.cost;
    });

    const viewabilityRate = totalImpr > 0 ? (viewableImpr / totalImpr) * 100 : 0;
    const avgCTR = totalImpr > 0 ? (totalClicks / totalImpr) * 100 : 0;
    const avgCPM = totalImpr > 0 ? (totalCost / totalImpr) * 1000 : 0;
    const avgViewableCPM = viewableImpr > 0 ? (totalCost / viewableImpr) * 1000 : 0;

    return {
      totalImpressions: totalImpr,
      viewableImpressions: viewableImpr,
      viewabilityRate,
      avgCPM,
      avgViewableCPM,
      totalClicks,
      avgCTR,
      totalCost,
      totalAds: ads.length,
    };
  }

  private analyzeBannerSizes(ads: DisplayAdItem[]): BannerSizePerformance[] {
    const sizeMap = new Map<string, any>();

    ads.forEach(ad => {
      const size = ad.bannerSize;
      const existing = sizeMap.get(size) || { impr: 0, viewableImpr: 0, clicks: 0, cost: 0, adCount: 0 };
      existing.impr += ad.impressions;
      existing.viewableImpr += ad.viewableImpressions;
      existing.clicks += ad.clicks;
      existing.cost += ad.cost;
      existing.adCount += 1;
      sizeMap.set(size, existing);
    });

    const sizes: BannerSizePerformance[] = [];
    sizeMap.forEach((data, size) => {
      sizes.push({
        size,
        impressions: data.impr,
        viewableImpressions: data.viewableImpr,
        viewabilityRate: data.impr > 0 ? (data.viewableImpr / data.impr) * 100 : 0,
        clicks: data.clicks,
        ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
        cpm: data.impr > 0 ? (data.cost / data.impr) * 1000 : 0,
        viewableCPM: data.viewableImpr > 0 ? (data.cost / data.viewableImpr) * 1000 : 0,
        cost: data.cost,
        adCount: data.adCount,
      });
    });

    return sizes.sort((a, b) => b.impressions - a.impressions);
  }

  private analyzeViewability(ads: DisplayAdItem[]): ViewabilityBreakdown {
    let viewable = 0, nonViewable = 0, measurable = 0, nonMeasurable = 0, totalImpr = 0;

    ads.forEach(ad => {
      viewable += ad.viewableImpressions;
      nonViewable += ad.nonViewableImpressions;
      measurable += ad.measurableImpressions;
      nonMeasurable += ad.impressions - ad.measurableImpressions;
      totalImpr += ad.impressions;
    });

    return {
      viewable,
      nonViewable,
      measurable,
      nonMeasurable,
      viewableRate: totalImpr > 0 ? (viewable / totalImpr) * 100 : 0,
      measurableRate: totalImpr > 0 ? (measurable / totalImpr) * 100 : 0,
    };
  }

  private analyzeAudiences(ads: DisplayAdItem[]): AudiencePerformance[] {
    const audienceMap = new Map<string, any>();

    ads.forEach(ad => {
      const audience = ad.audienceType;
      const existing = audienceMap.get(audience) || { impr: 0, viewableImpr: 0, clicks: 0, conversions: 0, cost: 0, adCount: 0 };
      existing.impr += ad.impressions;
      existing.viewableImpr += ad.viewableImpressions;
      existing.clicks += ad.clicks;
      existing.conversions += ad.conversions;
      existing.cost += ad.cost;
      existing.adCount += 1;
      audienceMap.set(audience, existing);
    });

    const audiences: AudiencePerformance[] = [];
    audienceMap.forEach((data, audienceType) => {
      audiences.push({
        audienceType,
        impressions: data.impr,
        viewableImpressions: data.viewableImpr,
        viewabilityRate: data.impr > 0 ? (data.viewableImpr / data.impr) * 100 : 0,
        clicks: data.clicks,
        ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
        conversions: data.conversions,
        cost: data.cost,
        cpm: data.impr > 0 ? (data.cost / data.impr) * 1000 : 0,
        adCount: data.adCount,
      });
    });

    return audiences.sort((a, b) => b.impressions - a.impressions);
  }

  private analyzeDevices(ads: DisplayAdItem[]): DevicePerformance[] {
    const deviceMap = new Map<string, any>();

    ads.forEach(ad => {
      const device = ad.device;
      const existing = deviceMap.get(device) || { impr: 0, viewableImpr: 0, clicks: 0, cost: 0, adCount: 0 };
      existing.impr += ad.impressions;
      existing.viewableImpr += ad.viewableImpressions;
      existing.clicks += ad.clicks;
      existing.cost += ad.cost;
      existing.adCount += 1;
      deviceMap.set(device, existing);
    });

    const devices: DevicePerformance[] = [];
    deviceMap.forEach((data, device) => {
      devices.push({
        device,
        impressions: data.impr,
        viewableImpressions: data.viewableImpr,
        viewabilityRate: data.impr > 0 ? (data.viewableImpr / data.impr) * 100 : 0,
        clicks: data.clicks,
        ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
        cost: data.cost,
        cpm: data.impr > 0 ? (data.cost / data.impr) * 1000 : 0,
        adCount: data.adCount,
      });
    });

    return devices.sort((a, b) => b.impressions - a.impressions);
  }

  private analyzeCampaigns(ads: DisplayAdItem[]): CampaignEfficiency[] {
    const campaignMap = new Map<string, any>();

    ads.forEach(ad => {
      const campaign = ad.campaign;
      const existing = campaignMap.get(campaign) || { impr: 0, viewableImpr: 0, clicks: 0, cost: 0, adCount: 0 };
      existing.impr += ad.impressions;
      existing.viewableImpr += ad.viewableImpressions;
      existing.clicks += ad.clicks;
      existing.cost += ad.cost;
      existing.adCount += 1;
      campaignMap.set(campaign, existing);
    });

    const campaigns: CampaignEfficiency[] = [];
    campaignMap.forEach((data, campaign) => {
      campaigns.push({
        campaign,
        impressions: data.impr,
        viewableImpressions: data.viewableImpr,
        viewabilityRate: data.impr > 0 ? (data.viewableImpr / data.impr) * 100 : 0,
        cpm: data.impr > 0 ? (data.cost / data.impr) * 1000 : 0,
        viewableCPM: data.viewableImpr > 0 ? (data.cost / data.viewableImpr) * 1000 : 0,
        clicks: data.clicks,
        ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
        cost: data.cost,
        adCount: data.adCount,
      });
    });

    return campaigns.sort((a, b) => b.cost - a.cost).slice(0, 10);
  }
}

// ============================================
// MAIN COMPONENT
// ============================================

export default function DisplayAdsAnalyzer() {
  const [isProcessing, setIsProcessing] = useState(false);
  const [report, setReport] = useState<DisplayAnalysisReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFileSelect = async (file: File) => {
    setIsProcessing(true);
    setError(null);
    setReport(null);

    try {
      const text = await file.text();
      const parser = new DisplayCSVParser();
      const { ads, dateRange } = parser.parse(text);

      if (ads.length === 0) {
        throw new Error('No ads found in CSV');
      }

      const analyzer = new DisplayAnalyzerEngine();
      const analysisReport = analyzer.analyze(ads, dateRange);
      
      setReport(analysisReport);
    } catch (err: any) {
      setError(err.message || 'Failed to process file');
    } finally {
      setIsProcessing(false);
    }
  };

  const formatNumber = (num: number): string => {
    return new Intl.NumberFormat('cs-CZ').format(Math.round(num));
  };

  const formatPercent = (num: number): string => {
    return num.toFixed(2) + '%';
  };

  const formatCurrency = (num: number): string => {
    return new Intl.NumberFormat('cs-CZ', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num) + ' Kč';
  };

  const getViewabilityColor = (rate: number): string => {
    if (rate >= 70) return 'text-emerald-400';
    if (rate >= 50) return 'text-yellow-400';
    return 'text-red-400';
  };

  const getViewabilityBg = (rate: number): string => {
    if (rate >= 70) return 'bg-emerald-950/20 border-emerald-900/50';
    if (rate >= 50) return 'bg-yellow-950/20 border-yellow-900/50';
    return 'bg-red-950/20 border-red-900/50';
  };

  return (
    <div className="min-h-screen bg-slate-950 py-12 px-4">
      <div className="max-w-7xl mx-auto">
        <div className="mb-8 text-center">
          <h1 className="text-5xl font-black text-white mb-4">
            🎨 Display Ads Analyzer
          </h1>
          <p className="text-xl text-slate-400">
            Analyze reach, viewability, and campaign performance
          </p>
        </div>

        {!report && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
            <div
              className={`border-2 border-dashed rounded-xl p-12 text-center transition-all ${
                isProcessing
                  ? 'opacity-50 pointer-events-none'
                  : 'border-slate-700 hover:border-slate-600 bg-slate-800/50'
              }`}
            >
              <div className="text-6xl mb-4">📊</div>
              <p className="text-lg font-medium text-white mb-2">
                Drag & drop your Display CSV here
              </p>
              <p className="text-sm text-slate-400 mb-6">
                Export from Google Ads: Reports → Display Ads Performance
              </p>
              <label className="inline-block px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg cursor-pointer transition-colors">
                Browse Files
                <input
                  type="file"
                  accept=".csv"
                  onChange={(e) => {
                    const files = e.target.files;
                    if (files && files.length > 0) {
                      handleFileSelect(files[0]);
                    }
                  }}
                  className="hidden"
                  disabled={isProcessing}
                />
              </label>
            </div>

            {isProcessing && (
              <div className="mt-6 p-4 bg-blue-950/20 border border-blue-900/50 rounded-lg">
                <div className="flex items-center gap-3">
                  <div className="animate-spin w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full"></div>
                  <span className="text-blue-400 font-medium">Analyzing display ads...</span>
                </div>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="mt-8 p-6 bg-red-950/20 border-2 border-red-900/50 rounded-xl">
            <div className="flex items-start gap-4">
              <span className="text-3xl">❌</span>
              <div>
                <h3 className="text-xl font-bold text-red-400 mb-2">Processing Error</h3>
                <p className="text-red-300">{error}</p>
                <button
                  onClick={() => setError(null)}
                  className="mt-4 px-4 py-2 bg-red-900/50 hover:bg-red-900 text-red-200 rounded-lg transition-colors"
                >
                  Try Again
                </button>
              </div>
            </div>
          </div>
        )}

        {report && (
          <div className="space-y-8">
            <div className="flex justify-end">
              <button
                onClick={() => {
                  setReport(null);
                  setError(null);
                }}
                className="px-6 py-3 bg-slate-800 hover:bg-slate-700 text-white rounded-lg border border-slate-700 transition-colors"
              >
                🔄 Analyze Another File
              </button>
            </div>

            {/* OVERVIEW */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
              <h2 className="text-2xl font-bold text-white mb-6">
                📊 Reach & Awareness Overview
              </h2>
              <div className="text-sm text-slate-400 mb-6">{report.dateRange}</div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                <div className="p-6 bg-blue-950/20 border-2 border-blue-900/50 rounded-xl">
                  <div className="text-sm text-slate-400 mb-2">Total Impressions</div>
                  <div className="text-4xl font-black text-blue-400">
                    {formatNumber(report.overview.totalImpressions)}
                  </div>
                </div>

                <div className={`p-6 border-2 rounded-xl ${getViewabilityBg(report.overview.viewabilityRate)}`}>
                  <div className="text-sm text-slate-400 mb-2">Viewability Rate</div>
                  <div className={`text-4xl font-black ${getViewabilityColor(report.overview.viewabilityRate)}`}>
                    {formatPercent(report.overview.viewabilityRate)}
                  </div>
                </div>

                <div className="p-6 bg-purple-950/20 border-2 border-purple-900/50 rounded-xl">
                  <div className="text-sm text-slate-400 mb-2">Avg CPM</div>
                  <div className="text-4xl font-black text-purple-400">
                    {formatCurrency(report.overview.avgCPM)}
                  </div>
                </div>

                <div className="p-6 bg-emerald-950/20 border-2 border-emerald-900/50 rounded-xl">
                  <div className="text-sm text-slate-400 mb-2">Avg CTR</div>
                  <div className="text-4xl font-black text-emerald-400">
                    {formatPercent(report.overview.avgCTR)}
                  </div>
                </div>
              </div>
            </div>

            {/* VIEWABILITY */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
              <h2 className="text-2xl font-bold text-white mb-6">
                👁️ Viewability Analysis
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div>
                  <h3 className="text-lg font-bold text-white mb-4">Viewable vs Non-Viewable</h3>
                  <div className="space-y-4">
                    <div>
                      <div className="flex justify-between mb-2">
                        <span className="text-sm text-slate-300">Viewable</span>
                        <span className="text-sm font-bold text-emerald-400">
                          {formatNumber(report.viewability.viewable)} ({formatPercent(report.viewability.viewableRate)})
                        </span>
                      </div>
                      <div className="w-full bg-slate-800 rounded-full h-3">
                        <div 
                          className="bg-emerald-600 h-3 rounded-full" 
                          style={{ width: `${report.viewability.viewableRate}%` }}
                        ></div>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between mb-2">
                        <span className="text-sm text-slate-300">Non-Viewable</span>
                        <span className="text-sm font-bold text-red-400">
                          {formatNumber(report.viewability.nonViewable)}
                        </span>
                      </div>
                      <div className="w-full bg-slate-800 rounded-full h-3">
                        <div 
                          className="bg-red-600 h-3 rounded-full" 
                          style={{ width: `${100 - report.viewability.viewableRate}%` }}
                        ></div>
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="text-lg font-bold text-white mb-4">Measurable vs Non-Measurable</h3>
                  <div className="space-y-4">
                    <div>
                      <div className="flex justify-between mb-2">
                        <span className="text-sm text-slate-300">Measurable</span>
                        <span className="text-sm font-bold text-blue-400">
                          {formatNumber(report.viewability.measurable)} ({formatPercent(report.viewability.measurableRate)})
                        </span>
                      </div>
                      <div className="w-full bg-slate-800 rounded-full h-3">
                        <div 
                          className="bg-blue-600 h-3 rounded-full" 
                          style={{ width: `${report.viewability.measurableRate}%` }}
                        ></div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* BANNER SIZES */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
              <h2 className="text-2xl font-bold text-white mb-6">
                📐 Banner Size Performance
              </h2>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-700">
                      <th className="text-left py-3 px-4 text-slate-400 font-semibold">Size</th>
                      <th className="text-right py-3 px-4 text-slate-400 font-semibold">Impressions</th>
                      <th className="text-right py-3 px-4 text-slate-400 font-semibold">Viewability</th>
                      <th className="text-right py-3 px-4 text-slate-400 font-semibold">CTR</th>
                      <th className="text-right py-3 px-4 text-slate-400 font-semibold">CPM</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.bannerSizes.slice(0, 10).map((size, idx) => (
                      <tr key={idx} className="border-b border-slate-800 hover:bg-slate-800/50">
                        <td className="py-3 px-4 font-mono text-white font-semibold">{size.size}</td>
                        <td className="py-3 px-4 text-right text-slate-300">{formatNumber(size.impressions)}</td>
                        <td className="py-3 px-4 text-right">
                          <span className={getViewabilityColor(size.viewabilityRate)}>
                            {formatPercent(size.viewabilityRate)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right text-emerald-400">{formatPercent(size.ctr)}</td>
                        <td className="py-3 px-4 text-right text-purple-400">{formatCurrency(size.cpm)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* AUDIENCES */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
              <h2 className="text-2xl font-bold text-white mb-6">
                🎯 Audience Performance
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {report.audiences.map((audience, idx) => {
                  const audienceColors = {
                    'RMK': { bg: 'bg-blue-950/20', border: 'border-blue-900/50', text: 'text-blue-400' },
                    'AKV': { bg: 'bg-purple-950/20', border: 'border-purple-900/50', text: 'text-purple-400' },
                    'Custom': { bg: 'bg-emerald-950/20', border: 'border-emerald-900/50', text: 'text-emerald-400' },
                    'Other': { bg: 'bg-slate-800/50', border: 'border-slate-700', text: 'text-slate-400' },
                  };
                  const colors = audienceColors[audience.audienceType as keyof typeof audienceColors] || audienceColors['Other'];

                  return (
                    <div key={idx} className={`p-6 rounded-xl border-2 ${colors.bg} ${colors.border}`}>
                      <div className="text-sm text-slate-400 mb-2">{audience.audienceType}</div>
                      <div className={`text-3xl font-black ${colors.text} mb-4`}>
                        {formatNumber(audience.impressions)}
                      </div>
                      
                      <div className="space-y-2 text-xs">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Viewability:</span>
                          <span className={getViewabilityColor(audience.viewabilityRate)}>
                            {formatPercent(audience.viewabilityRate)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">CTR:</span>
                          <span className="text-white">{formatPercent(audience.ctr)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">CPM:</span>
                          <span className="text-white">{formatCurrency(audience.cpm)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* DEVICES */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
              <h2 className="text-2xl font-bold text-white mb-6">
                📱 Device Performance
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {report.devices.map((device, idx) => (
                  <div key={idx} className="p-6 bg-slate-800/50 rounded-xl border border-slate-700">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <div className="text-2xl mb-2">
                          {device.device === 'Mobile' ? '📱' : device.device === 'PC' ? '💻' : '❓'}
                        </div>
                        <div className="text-lg font-bold text-white">{device.device}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-2xl font-black text-blue-400">
                          {formatNumber(device.impressions)}
                        </div>
                        <div className="text-xs text-slate-500">impressions</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 text-xs">
                      <div>
                        <div className="text-slate-500 mb-1">Viewability</div>
                        <div className={`font-bold ${getViewabilityColor(device.viewabilityRate)}`}>
                          {formatPercent(device.viewabilityRate)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 mb-1">CTR</div>
                        <div className="font-bold text-white">{formatPercent(device.ctr)}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* CAMPAIGNS */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
              <h2 className="text-2xl font-bold text-white mb-6">
                💰 Top Campaigns by Spend
              </h2>

              <div className="space-y-4">
                {report.campaigns.map((campaign, idx) => (
                  <div key={idx} className="p-6 bg-slate-800/50 rounded-xl border border-slate-700">
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-2">
                          <span className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold text-sm">
                            {idx + 1}
                          </span>
                          <h3 className="text-sm font-bold text-white">{campaign.campaign}</h3>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xl font-black text-white">{formatCurrency(campaign.cost)}</div>
                        <div className="text-xs text-slate-500">total spend</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-xs">
                      <div>
                        <div className="text-slate-500 mb-1">Impressions</div>
                        <div className="font-bold text-white">{formatNumber(campaign.impressions)}</div>
                      </div>
                      <div>
                        <div className="text-slate-500 mb-1">Viewability</div>
                        <div className={`font-bold ${getViewabilityColor(campaign.viewabilityRate)}`}>
                          {formatPercent(campaign.viewabilityRate)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 mb-1">CTR</div>
                        <div className="font-bold text-emerald-400">{formatPercent(campaign.ctr)}</div>
                      </div>
                      <div>
                        <div className="text-slate-500 mb-1">CPM</div>
                        <div className="font-bold text-purple-400">{formatCurrency(campaign.cpm)}</div>
                      </div>
                      <div>
                        <div className="text-slate-500 mb-1">Viewable CPM</div>
                        <div className="font-bold text-white">{formatCurrency(campaign.viewableCPM)}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
