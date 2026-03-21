'use client';

import { FeedHealthReport, ProductDistribution, TitleAnalysis } from '../lib/feedTypes';

interface HealthDashboardProps {
  health: FeedHealthReport;
  distribution: ProductDistribution;
  titleAnalysis: TitleAnalysis;
}

export default function HealthDashboard({ health, distribution, titleAnalysis }: HealthDashboardProps) {
  const getScoreColor = (score: number) => {
    if (score >= 80) return 'text-emerald-400';
    if (score >= 60) return 'text-yellow-400';
    if (score >= 40) return 'text-orange-400';
    return 'text-red-400';
  };

  const getScoreBg = (score: number) => {
    if (score >= 80) return 'bg-emerald-950/20 border-emerald-900/50';
    if (score >= 60) return 'bg-yellow-950/20 border-yellow-900/50';
    if (score >= 40) return 'bg-orange-950/20 border-orange-900/50';
    return 'bg-red-950/20 border-red-900/50';
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'critical': return 'bg-red-900/50 text-red-400 border-red-800';
      case 'high': return 'bg-orange-900/50 text-orange-400 border-orange-800';
      case 'medium': return 'bg-yellow-900/50 text-yellow-400 border-yellow-800';
      case 'low': return 'bg-blue-900/50 text-blue-400 border-blue-800';
      default: return 'bg-slate-900/50 text-slate-400 border-slate-800';
    }
  };

  return (
    <div className="space-y-8">
      {/* OVERVIEW SECTION */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
        <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-3">
          <span>🏥</span> Feed Health Overview
        </h2>
        
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          {/* Overall Score */}
          <div className={`p-6 rounded-xl border-2 ${getScoreBg(health.overview.overallScore)}`}>
            <div className="text-sm text-slate-400 mb-2">Overall Score</div>
            <div className={`text-5xl font-black ${getScoreColor(health.overview.overallScore)}`}>
              {health.overview.overallScore}
            </div>
            <div className="text-xs text-slate-500 mt-2">out of 100</div>
          </div>

          {/* Total Products */}
          <div className="p-6 bg-blue-950/20 border-2 border-blue-900/50 rounded-xl">
            <div className="text-sm text-slate-400 mb-2">Total Products</div>
            <div className="text-4xl font-black text-blue-400">
              {health.overview.totalProducts.toLocaleString()}
            </div>
            <div className="text-xs text-emerald-400 mt-2">
              ✓ {health.overview.validProducts.toLocaleString()} valid
            </div>
          </div>

          {/* Invalid Products */}
          <div className="p-6 bg-orange-950/20 border-2 border-orange-900/50 rounded-xl">
            <div className="text-sm text-slate-400 mb-2">Issues Found</div>
            <div className="text-4xl font-black text-orange-400">
              {health.overview.invalidProducts.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 mt-2">
              {((health.overview.invalidProducts / health.overview.totalProducts) * 100).toFixed(1)}% of total
            </div>
          </div>

          {/* Last Analyzed */}
          <div className="p-6 bg-slate-800/50 border-2 border-slate-700 rounded-xl">
            <div className="text-sm text-slate-400 mb-2">Last Analyzed</div>
            <div className="text-lg font-bold text-white">
              {new Date(health.overview.lastAnalyzed).toLocaleTimeString()}
            </div>
            <div className="text-xs text-slate-500 mt-2">
              {new Date(health.overview.lastAnalyzed).toLocaleDateString()}
            </div>
          </div>
        </div>

        {/* Critical Issues Alert */}
        {health.missingAttributes.critical.missingIdentifiers > 0 && (
          <div className="p-4 bg-red-950/20 border border-red-900/50 rounded-lg">
            <div className="flex items-start gap-3">
              <span className="text-2xl">🚨</span>
              <div>
                <div className="font-bold text-red-400 mb-1">Critical Issue Detected</div>
                <div className="text-sm text-red-300">
                  {health.missingAttributes.critical.missingIdentifiers} products are missing all identifiers (GTIN, MPN, Brand).
                  These products may be disapproved by Google Merchant Center.
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* MISSING ATTRIBUTES */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
        <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-3">
          <span>⚠️</span> Missing Attributes
        </h2>

        <div className="space-y-6">
          {/* Critical */}
          <div>
            <h3 className="text-sm font-bold text-red-400 uppercase mb-3">Critical (GMC Required)</h3>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <AttributeCard
                label="GTIN"
                count={health.missingAttributes.critical.missingGTIN}
                total={health.overview.totalProducts}
                critical
              />
              <AttributeCard
                label="Brand"
                count={health.missingAttributes.critical.missingBrand}
                total={health.overview.totalProducts}
                critical
              />
              <AttributeCard
                label="MPN"
                count={health.missingAttributes.critical.missingMPN}
                total={health.overview.totalProducts}
                critical
              />
              <AttributeCard
                label="Images"
                count={health.missingAttributes.critical.missingImages}
                total={health.overview.totalProducts}
                critical
              />
              <AttributeCard
                label="Identifiers"
                count={health.missingAttributes.critical.missingIdentifiers}
                total={health.overview.totalProducts}
                critical
              />
            </div>
          </div>

          {/* Recommended */}
          <div>
            <h3 className="text-sm font-bold text-yellow-400 uppercase mb-3">Recommended (Best Practice)</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <AttributeCard
                label="Descriptions"
                count={health.missingAttributes.recommended.missingDescriptions}
                total={health.overview.totalProducts}
              />
              <AttributeCard
                label="Categories"
                count={health.missingAttributes.recommended.missingCategories}
                total={health.overview.totalProducts}
              />
              <AttributeCard
                label="Colors"
                count={health.missingAttributes.recommended.missingColors}
                total={health.overview.totalProducts}
              />
              <AttributeCard
                label="Sizes"
                count={health.missingAttributes.recommended.missingSizes}
                total={health.overview.totalProducts}
              />
            </div>
          </div>
        </div>
      </div>

      {/* QUALITY ISSUES */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
        <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-3">
          <span>🔍</span> Quality Issues
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Title Issues */}
          <div className="p-6 bg-slate-800/50 rounded-xl">
            <h3 className="font-bold text-white mb-4">Title Issues</h3>
            <div className="space-y-3">
              <IssueRow label="Too short (<30 chars)" count={health.qualityIssues.titleIssues.tooShort} />
              <IssueRow label="Too long (>150 chars)" count={health.qualityIssues.titleIssues.tooLong} />
              <IssueRow label="Missing brand" count={health.qualityIssues.titleIssues.missingBrand} />
            </div>
          </div>

          {/* Description Issues */}
          <div className="p-6 bg-slate-800/50 rounded-xl">
            <h3 className="font-bold text-white mb-4">Description Issues</h3>
            <div className="space-y-3">
              <IssueRow label="Too short (<200 chars)" count={health.qualityIssues.descriptionIssues.tooShort} />
              <IssueRow label="Missing" count={health.qualityIssues.descriptionIssues.missing} />
            </div>
          </div>

          {/* Image Issues */}
          <div className="p-6 bg-slate-800/50 rounded-xl">
            <h3 className="font-bold text-white mb-4">Image Issues</h3>
            <div className="space-y-3">
              <IssueRow label="Missing images" count={health.qualityIssues.imageIssues.missing} />
              <IssueRow label="Potentially broken URLs" count={health.qualityIssues.imageIssues.potentiallyBroken} />
            </div>
          </div>

          {/* Price Issues */}
          <div className="p-6 bg-slate-800/50 rounded-xl">
            <h3 className="font-bold text-white mb-4">Price Issues</h3>
            <div className="space-y-3">
              <IssueRow label="Missing price" count={health.qualityIssues.priceIssues.missing} />
              <IssueRow label="Invalid format" count={health.qualityIssues.priceIssues.invalidFormat} />
              <IssueRow label="Zero prices" count={health.qualityIssues.priceIssues.zeroPrices} />
            </div>
          </div>
        </div>
      </div>

      {/* RECOMMENDATIONS */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
        <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-3">
          <span>💡</span> Recommendations ({health.recommendations.length})
        </h2>

        <div className="space-y-4">
          {health.recommendations.map((rec, idx) => (
            <div key={idx} className="p-6 bg-slate-800/50 rounded-xl border border-slate-700 hover:border-slate-600 transition-colors">
              <div className="flex items-start gap-4">
                <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase border ${getPriorityColor(rec.priority)}`}>
                  {rec.priority}
                </span>
                <div className="flex-1">
                  <h3 className="font-bold text-white mb-2">{rec.issue}</h3>
                  <p className="text-sm text-slate-400 mb-3">{rec.impact}</p>
                  <div className="flex items-center gap-6 text-sm">
                    <div>
                      <span className="text-slate-500">Affected:</span>
                      <span className="ml-2 font-bold text-orange-400">{rec.affectedProducts.toLocaleString()}</span>
                    </div>
                    {rec.estimatedRevenueLift && (
                      <div>
                        <span className="text-slate-500">Potential lift:</span>
                        <span className="ml-2 font-bold text-emerald-400">{rec.estimatedRevenueLift}</span>
                      </div>
                    )}
                  </div>
                  <div className="mt-4 p-3 bg-blue-950/20 border border-blue-900/50 rounded">
                    <div className="text-xs text-slate-500 uppercase mb-1">Action Required</div>
                    <div className="text-sm text-blue-300">{rec.action}</div>
                  </div>
                </div>
              </div>
            </div>
          ))}

          {health.recommendations.length === 0 && (
            <div className="p-8 text-center">
              <div className="text-6xl mb-4">🎉</div>
              <div className="text-xl font-bold text-emerald-400 mb-2">Perfect Feed!</div>
              <div className="text-slate-400">No critical issues detected. Your feed is in great shape!</div>
            </div>
          )}
        </div>
      </div>

      {/* DISTRIBUTION ANALYSIS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* By Category */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
          <h2 className="text-xl font-bold text-white mb-6">📦 Top Categories</h2>
          <div className="space-y-3">
            {distribution.byCategory.slice(0, 5).map((cat, idx) => (
              <div key={idx} className="flex items-center gap-3">
                <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center font-bold text-white text-sm">
                  {idx + 1}
                </div>
                <div className="flex-1">
                  <div className="text-sm font-medium text-white">{cat.name}</div>
                  <div className="text-xs text-slate-500">
                    {cat.count} products • Avg: {cat.avgPrice.toFixed(0)} CZK
                  </div>
                </div>
                <div className="text-sm font-bold text-blue-400">{cat.percentage.toFixed(1)}%</div>
              </div>
            ))}
          </div>
        </div>

        {/* By Availability */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
          <h2 className="text-xl font-bold text-white mb-6">📊 Availability Status</h2>
          <div className="space-y-4">
            {Object.entries(distribution.byAvailability).map(([status, count]) => (
              <div key={status} className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`w-3 h-3 rounded-full ${
                    status === 'in stock' ? 'bg-emerald-400' :
                    status === 'out of stock' ? 'bg-red-400' :
                    status === 'preorder' ? 'bg-yellow-400' :
                    status === 'backorder' ? 'bg-orange-400' : 'bg-slate-400'
                  }`}></div>
                  <span className="text-sm text-white capitalize">{status}</span>
                </div>
                <span className="text-sm font-bold text-slate-300">{count.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* TITLE ANALYSIS */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
        <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-3">
          <span>📝</span> Title Optimization Analysis
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div>
            <div className="mb-6">
              <div className="text-sm text-slate-400 mb-2">Average Title Length</div>
              <div className="text-4xl font-black text-blue-400">{Math.round(titleAnalysis.averageLength)} chars</div>
              <div className="text-xs text-slate-500 mt-1">Optimal: 70-150 characters</div>
            </div>

            <div>
              <div className="text-sm font-bold text-slate-400 uppercase mb-3">Title Patterns</div>
              <div className="space-y-2">
                <PatternRow label="With Brand" count={titleAnalysis.patterns.withBrand} total={health.overview.totalProducts} />
                <PatternRow label="With Color" count={titleAnalysis.patterns.withColor} total={health.overview.totalProducts} />
                <PatternRow label="With Size" count={titleAnalysis.patterns.withSize} total={health.overview.totalProducts} />
                <PatternRow label="With Price" count={titleAnalysis.patterns.withPrice} total={health.overview.totalProducts} />
              </div>
            </div>
          </div>

          <div>
            <div className="text-sm font-bold text-slate-400 uppercase mb-3">Optimization Suggestions</div>
            <div className="space-y-3">
              {titleAnalysis.suggestions.map((suggestion, idx) => (
                <div key={idx} className="p-3 bg-blue-950/20 border border-blue-900/50 rounded-lg">
                  <div className="text-sm text-blue-300">{suggestion}</div>
                </div>
              ))}
              {titleAnalysis.suggestions.length === 0 && (
                <div className="p-4 text-center text-slate-500">No optimization suggestions</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Helper Components
function AttributeCard({ label, count, total, critical }: any) {
  const percentage = ((count / total) * 100).toFixed(1);
  const isHigh = parseFloat(percentage) > 30;
  
  return (
    <div className={`p-4 rounded-lg border ${
      critical 
        ? isHigh ? 'bg-red-950/20 border-red-900/50' : 'bg-slate-800/50 border-slate-700'
        : isHigh ? 'bg-yellow-950/20 border-yellow-900/50' : 'bg-slate-800/50 border-slate-700'
    }`}>
      <div className="text-xs text-slate-400 mb-1">{label}</div>
      <div className={`text-2xl font-black ${
        isHigh ? (critical ? 'text-red-400' : 'text-yellow-400') : 'text-slate-400'
      }`}>
        {count.toLocaleString()}
      </div>
      <div className="text-[10px] text-slate-500 mt-1">{percentage}% missing</div>
    </div>
  );
}

function IssueRow({ label, count }: any) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-sm text-slate-400">{label}</span>
      <span className="text-sm font-bold text-orange-400">{count.toLocaleString()}</span>
    </div>
  );
}

function PatternRow({ label, count, total }: any) {
  const percentage = ((count / total) * 100).toFixed(1);
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1">
        <div className="flex justify-between items-center mb-1">
          <span className="text-sm text-slate-300">{label}</span>
          <span className="text-xs font-bold text-blue-400">{percentage}%</span>
        </div>
        <div className="w-full bg-slate-800 rounded-full h-2">
          <div className="bg-blue-600 h-2 rounded-full" style={{ width: `${percentage}%` }}></div>
        </div>
      </div>
    </div>
  );
}
