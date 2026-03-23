'use client';

import { useState } from 'react';

// ============================================
// TYPES
// ============================================

type CSVFileType = 'demographics' | 'placements' | 'time_location' | 'unknown';

interface UploadedFile {
  file: File;
  type: CSVFileType;
  parsed: boolean;
}

interface DemographicItem {
  age: string;
  gender: string;
  device: string;
  impressions: number;
  clicks: number;
  ctr: number;
  conversions: number;
  convRate: number;
  cost: number;
  cpa: number;
}

interface PlacementItem {
  placement: string;
  placementType: string;
  topic: string;
  impressions: number;
  clicks: number;
  ctr: number;
  conversions: number;
  convRate: number;
  cost: number;
  cpa: number;
}

interface TimeLocationItem {
  dayOfWeek: string;
  hourOfDay: number;
  city: string;
  region: string;
  country: string;
  impressions: number;
  clicks: number;
  ctr: number;
  conversions: number;
  convRate: number;
  cost: number;
  cpa: number;
}

interface AgePerformance {
  ageGroup: string;
  impressions: number;
  clicks: number;
  ctr: number;
  conversions: number;
  convRate: number;
  cost: number;
  cpa: number;
}

interface GenderPerformance {
  gender: string;
  impressions: number;
  clicks: number;
  ctr: number;
  conversions: number;
  convRate: number;
  cost: number;
  cpa: number;
}

interface DevicePerformance {
  device: string;
  impressions: number;
  clicks: number;
  ctr: number;
  conversions: number;
  cost: number;
  cpa: number;
}

interface TopPlacement {
  placement: string;
  type: string;
  topic: string;
  impressions: number;
  clicks: number;
  ctr: number;
  conversions: number;
  cost: number;
  cpa: number;
  qualityScore: number;
}

interface TopicPerformance {
  topic: string;
  impressions: number;
  clicks: number;
  ctr: number;
  conversions: number;
  cost: number;
  placementCount: number;
}

interface DayPerformance {
  day: string;
  impressions: number;
  clicks: number;
  ctr: number;
  conversions: number;
  cost: number;
  cpa: number;
}

interface HourPerformance {
  hour: number;
  impressions: number;
  clicks: number;
  ctr: number;
  conversions: number;
  cost: number;
}

interface LocationPerformance {
  location: string;
  city: string;
  region: string;
  impressions: number;
  clicks: number;
  ctr: number;
  conversions: number;
  cost: number;
  cpa: number;
}

interface Recommendation {
  type: 'positive' | 'negative' | 'opportunity';
  priority: 'high' | 'medium' | 'low';
  category: 'demographics' | 'placement' | 'time' | 'location';
  title: string;
  description: string;
  metric?: string;
  value?: number;
}

interface DemographyAnalysisReport {
  demographics?: {
    ages: AgePerformance[];
    genders: GenderPerformance[];
    devices: DevicePerformance[];
    bestSegment: string;
    worstSegment: string;
  };
  placements?: {
    topPlacements: TopPlacement[];
    topics: TopicPerformance[];
    avgQualityScore: number;
    blocklistCandidates: TopPlacement[];
  };
  timeLocation?: {
    days: DayPerformance[];
    hours: HourPerformance[];
    locations: LocationPerformance[];
    bestDay: string;
    bestHour: number;
    topCity: string;
  };
  recommendations: Recommendation[];
  filesUploaded: CSVFileType[];
  dateRange: string;
}

// ============================================
// BASE PARSER
// ============================================

class BaseCSVParser {
  protected parseCSVLine(line: string): string[] {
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
    return values.map(v => v.trim().replace(/^"|"$/g, ''));
  }

  protected parseNumber(value: string): number {
    if (!value || value === '--' || value.trim() === '') return 0;
    const cleaned = value.replace(/"/g, '').replace(/,/g, '');
    const num = parseFloat(cleaned);
    return isNaN(num) ? 0 : num;
  }

  protected parsePercentage(value: string): number {
    if (!value || value === '--' || value.trim() === '') return 0;
    const cleaned = value.replace('%', '').replace(/,/g, '').trim();
    const num = parseFloat(cleaned);
    return isNaN(num) ? 0 : num;
  }

  protected detectDateRange(lines: string[]): string {
    if (lines.length > 1) {
      const line = lines[1].replace(/"/g, '').trim();
      if (line.match(/\d{4}/) || line.includes('-')) {
        return line;
      }
    }
    return 'Unknown date range';
  }
}

// ============================================
// TYPE DETECTOR
// ============================================

class CSVTypeDetector {
  detectType(csvText: string): CSVFileType {
    const lines = csvText.split('\n').filter(line => line.trim());
    if (lines.length < 3) return 'unknown';

    const headerLine = lines[2] || lines[1] || lines[0];
    const headers = headerLine.toLowerCase();

    if (headers.includes('age') && headers.includes('gender')) {
      return 'demographics';
    }

    if (headers.includes('placement') || headers.includes('website') || headers.includes('topic')) {
      return 'placements';
    }

    if ((headers.includes('day of week') || headers.includes('hour of day')) && 
        (headers.includes('city') || headers.includes('region') || headers.includes('location'))) {
      return 'time_location';
    }

    if (headers.includes('day of week') || headers.includes('hour of day')) {
      return 'time_location';
    }

    if (headers.includes('city') || headers.includes('region')) {
      return 'time_location';
    }

    return 'unknown';
  }
}

// ============================================
// DEMOGRAPHICS PARSER
// ============================================

class DemographicsParser extends BaseCSVParser {
  parse(csvText: string): { items: DemographicItem[], dateRange: string } {
    const lines = csvText.split('\n').filter(line => line.trim());
    
    if (lines.length < 3) {
      throw new Error('Invalid demographics CSV format');
    }

    const dateRange = this.detectDateRange(lines);
    const headers = this.parseCSVLine(lines[2]);
    const colMap = this.createColumnMap(headers);

    const items: DemographicItem[] = [];

    for (let i = 3; i < lines.length; i++) {
      try {
        const values = this.parseCSVLine(lines[i]);
        if (values.length < 5) continue;

        const item: DemographicItem = {
          age: values[colMap.age] || 'Unknown',
          gender: values[colMap.gender] || 'Unknown',
          device: values[colMap.device] || 'Unknown',
          impressions: this.parseNumber(values[colMap.impressions]),
          clicks: this.parseNumber(values[colMap.clicks]),
          ctr: this.parsePercentage(values[colMap.ctr]),
          conversions: this.parseNumber(values[colMap.conversions]),
          convRate: this.parsePercentage(values[colMap.convRate]),
          cost: this.parseNumber(values[colMap.cost]),
          cpa: this.parseNumber(values[colMap.cpa]),
        };

        items.push(item);
      } catch (error) {
        console.error(`Error parsing demographics row ${i}:`, error);
      }
    }

    console.log(`✅ Parsed ${items.length} demographic items`);
    return { items, dateRange };
  }

  private createColumnMap(headers: string[]): Record<string, number> {
    const map: Record<string, number> = {};

    headers.forEach((header, index) => {
      const normalized = header.trim().toLowerCase();

      if (normalized === 'age' || normalized === 'age range') map.age = index;
      if (normalized === 'gender') map.gender = index;
      if (normalized === 'device' || normalized === 'device type') map.device = index;
      if (normalized === 'impr.' || normalized === 'impressions') map.impressions = index;
      if (normalized === 'clicks') map.clicks = index;
      if (normalized === 'ctr') map.ctr = index;
      if (normalized === 'conversions' || normalized === 'conv.') map.conversions = index;
      if (normalized === 'conv. rate' || normalized === 'conversion rate') map.convRate = index;
      if (normalized === 'cost') map.cost = index;
      if (normalized === 'cost / conv.' || normalized === 'cpa') map.cpa = index;
    });

    return map;
  }
}

// ============================================
// PLACEMENTS PARSER
// ============================================

class PlacementsParser extends BaseCSVParser {
  parse(csvText: string): { items: PlacementItem[], dateRange: string } {
    const lines = csvText.split('\n').filter(line => line.trim());
    
    if (lines.length < 3) {
      throw new Error('Invalid placements CSV format');
    }

    const dateRange = this.detectDateRange(lines);
    const headers = this.parseCSVLine(lines[2]);
    const colMap = this.createColumnMap(headers);

    const items: PlacementItem[] = [];

    for (let i = 3; i < lines.length; i++) {
      try {
        const values = this.parseCSVLine(lines[i]);
        if (values.length < 5) continue;

        const item: PlacementItem = {
          placement: values[colMap.placement] || 'Unknown',
          placementType: values[colMap.placementType] || 'Unknown',
          topic: values[colMap.topic] || 'Unknown',
          impressions: this.parseNumber(values[colMap.impressions]),
          clicks: this.parseNumber(values[colMap.clicks]),
          ctr: this.parsePercentage(values[colMap.ctr]),
          conversions: this.parseNumber(values[colMap.conversions]),
          convRate: this.parsePercentage(values[colMap.convRate]),
          cost: this.parseNumber(values[colMap.cost]),
          cpa: this.parseNumber(values[colMap.cpa]),
        };

        items.push(item);
      } catch (error) {
        console.error(`Error parsing placement row ${i}:`, error);
      }
    }

    console.log(`✅ Parsed ${items.length} placement items`);
    return { items, dateRange };
  }

  private createColumnMap(headers: string[]): Record<string, number> {
    const map: Record<string, number> = {};

    headers.forEach((header, index) => {
      const normalized = header.trim().toLowerCase();

      if (normalized === 'placement' || normalized === 'website') map.placement = index;
      if (normalized === 'placement type' || normalized === 'type') map.placementType = index;
      if (normalized === 'topic' || normalized === 'content topic') map.topic = index;
      if (normalized === 'impr.' || normalized === 'impressions') map.impressions = index;
      if (normalized === 'clicks') map.clicks = index;
      if (normalized === 'ctr') map.ctr = index;
      if (normalized === 'conversions' || normalized === 'conv.') map.conversions = index;
      if (normalized === 'conv. rate' || normalized === 'conversion rate') map.convRate = index;
      if (normalized === 'cost') map.cost = index;
      if (normalized === 'cost / conv.' || normalized === 'cpa') map.cpa = index;
    });

    return map;
  }
}

// ============================================
// TIME & LOCATION PARSER
// ============================================

class TimeLocationParser extends BaseCSVParser {
  parse(csvText: string): { items: TimeLocationItem[], dateRange: string } {
    const lines = csvText.split('\n').filter(line => line.trim());
    
    if (lines.length < 3) {
      throw new Error('Invalid time/location CSV format');
    }

    const dateRange = this.detectDateRange(lines);
    const headers = this.parseCSVLine(lines[2]);
    const colMap = this.createColumnMap(headers);

    const items: TimeLocationItem[] = [];

    for (let i = 3; i < lines.length; i++) {
      try {
        const values = this.parseCSVLine(lines[i]);
        if (values.length < 5) continue;

        const item: TimeLocationItem = {
          dayOfWeek: values[colMap.dayOfWeek] || 'Unknown',
          hourOfDay: this.parseHour(values[colMap.hourOfDay]),
          city: values[colMap.city] || values[colMap.location] || 'Unknown',
          region: values[colMap.region] || 'Unknown',
          country: values[colMap.country] || 'Unknown',
          impressions: this.parseNumber(values[colMap.impressions]),
          clicks: this.parseNumber(values[colMap.clicks]),
          ctr: this.parsePercentage(values[colMap.ctr]),
          conversions: this.parseNumber(values[colMap.conversions]),
          convRate: this.parsePercentage(values[colMap.convRate]),
          cost: this.parseNumber(values[colMap.cost]),
          cpa: this.parseNumber(values[colMap.cpa]),
        };

        items.push(item);
      } catch (error) {
        console.error(`Error parsing time/location row ${i}:`, error);
      }
    }

    console.log(`✅ Parsed ${items.length} time/location items`);
    return { items, dateRange };
  }

  private parseHour(value: string): number {
    if (!value || value === '--') return -1;
    
    const match = value.match(/(\d{1,2})/);
    if (match) {
      const hour = parseInt(match[1]);
      return hour >= 0 && hour <= 23 ? hour : -1;
    }
    
    return -1;
  }

  private createColumnMap(headers: string[]): Record<string, number> {
    const map: Record<string, number> = {};

    headers.forEach((header, index) => {
      const normalized = header.trim().toLowerCase();

      if (normalized === 'day of week' || normalized === 'day') map.dayOfWeek = index;
      if (normalized === 'hour of day' || normalized === 'hour') map.hourOfDay = index;
      if (normalized === 'city' || normalized === 'user location') map.city = index;
      if (normalized === 'region' || normalized === 'state') map.region = index;
      if (normalized === 'country') map.country = index;
      if (normalized === 'location' || normalized === 'geographic location') map.location = index;
      if (normalized === 'impr.' || normalized === 'impressions') map.impressions = index;
      if (normalized === 'clicks') map.clicks = index;
      if (normalized === 'ctr') map.ctr = index;
      if (normalized === 'conversions' || normalized === 'conv.') map.conversions = index;
      if (normalized === 'conv. rate' || normalized === 'conversion rate') map.convRate = index;
      if (normalized === 'cost') map.cost = index;
      if (normalized === 'cost / conv.' || normalized === 'cpa') map.cpa = index;
    });

    return map;
  }
}

// ============================================
// ANALYZER ENGINE (abbreviated for space)
// ============================================

class DemographyAnalyzerEngine {
  analyze(
    demographics: DemographicItem[] | null,
    placements: PlacementItem[] | null,
    timeLocation: TimeLocationItem[] | null,
    dateRange: string
  ): DemographyAnalysisReport {
    
    const filesUploaded: CSVFileType[] = [];
    if (demographics) filesUploaded.push('demographics');
    if (placements) filesUploaded.push('placements');
    if (timeLocation) filesUploaded.push('time_location');

    const report: DemographyAnalysisReport = {
      filesUploaded,
      dateRange,
      recommendations: [],
    };

    if (demographics && demographics.length > 0) {
      report.demographics = this.analyzeDemographics(demographics);
    }

    if (placements && placements.length > 0) {
      report.placements = this.analyzePlacements(placements);
    }

    if (timeLocation && timeLocation.length > 0) {
      report.timeLocation = this.analyzeTimeLocation(timeLocation);
    }

    report.recommendations = this.generateRecommendations(report);

    return report;
  }

  private analyzeDemographics(items: DemographicItem[]) {
    const ageMap = new Map<string, any>();
    const genderMap = new Map<string, any>();
    const deviceMap = new Map<string, any>();

    items.forEach(item => {
      // Age
      const age = item.age || 'Unknown';
      const ageData = ageMap.get(age) || { impr: 0, clicks: 0, conversions: 0, cost: 0 };
      ageData.impr += item.impressions;
      ageData.clicks += item.clicks;
      ageData.conversions += item.conversions;
      ageData.cost += item.cost;
      ageMap.set(age, ageData);

      // Gender
      const gender = item.gender || 'Unknown';
      const genderData = genderMap.get(gender) || { impr: 0, clicks: 0, conversions: 0, cost: 0 };
      genderData.impr += item.impressions;
      genderData.clicks += item.clicks;
      genderData.conversions += item.conversions;
      genderData.cost += item.cost;
      genderMap.set(gender, genderData);

      // Device
      const device = item.device || 'Unknown';
      const deviceData = deviceMap.get(device) || { impr: 0, clicks: 0, conversions: 0, cost: 0 };
      deviceData.impr += item.impressions;
      deviceData.clicks += item.clicks;
      deviceData.conversions += item.conversions;
      deviceData.cost += item.cost;
      deviceMap.set(device, deviceData);
    });

    const ages: AgePerformance[] = [];
    ageMap.forEach((data, ageGroup) => {
      ages.push({
        ageGroup,
        impressions: data.impr,
        clicks: data.clicks,
        ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
        conversions: data.conversions,
        convRate: data.clicks > 0 ? (data.conversions / data.clicks) * 100 : 0,
        cost: data.cost,
        cpa: data.conversions > 0 ? data.cost / data.conversions : 0,
      });
    });

    const genders: GenderPerformance[] = [];
    genderMap.forEach((data, gender) => {
      genders.push({
        gender,
        impressions: data.impr,
        clicks: data.clicks,
        ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
        conversions: data.conversions,
        convRate: data.clicks > 0 ? (data.conversions / data.clicks) * 100 : 0,
        cost: data.cost,
        cpa: data.conversions > 0 ? data.cost / data.conversions : 0,
      });
    });

    const devices: DevicePerformance[] = [];
    deviceMap.forEach((data, device) => {
      devices.push({
        device,
        impressions: data.impr,
        clicks: data.clicks,
        ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
        conversions: data.conversions,
        cost: data.cost,
        cpa: data.conversions > 0 ? data.cost / data.conversions : 0,
      });
    });

    let bestSegment = '';
    let worstSegment = '';
    let bestCPA = Infinity;
    let worstCPA = 0;

    items.forEach(item => {
      const segment = `${item.age} ${item.gender} ${item.device}`;
      if (item.conversions > 0) {
        if (item.cpa < bestCPA && item.cpa > 0) {
          bestCPA = item.cpa;
          bestSegment = segment;
        }
        if (item.cpa > worstCPA) {
          worstCPA = item.cpa;
          worstSegment = segment;
        }
      }
    });

    return {
      ages: ages.sort((a, b) => b.conversions - a.conversions),
      genders: genders.sort((a, b) => b.conversions - a.conversions),
      devices: devices.sort((a, b) => b.impressions - a.impressions),
      bestSegment,
      worstSegment,
    };
  }

  private analyzePlacements(items: PlacementItem[]) {
    const placementMap = new Map<string, any>();
    const topicMap = new Map<string, any>();

    items.forEach(item => {
      // Placements
      const key = item.placement;
      const pData = placementMap.get(key) || {
        type: item.placementType,
        topic: item.topic,
        impr: 0,
        clicks: 0,
        conversions: 0,
        cost: 0,
      };
      pData.impr += item.impressions;
      pData.clicks += item.clicks;
      pData.conversions += item.conversions;
      pData.cost += item.cost;
      placementMap.set(key, pData);

      // Topics
      const topic = item.topic || 'Unknown';
      const tData = topicMap.get(topic) || { impr: 0, clicks: 0, conversions: 0, cost: 0, count: 0 };
      tData.impr += item.impressions;
      tData.clicks += item.clicks;
      tData.conversions += item.conversions;
      tData.cost += item.cost;
      tData.count += 1;
      topicMap.set(topic, tData);
    });

    const placements: TopPlacement[] = [];
    placementMap.forEach((data, placement) => {
      const ctr = data.impr > 0 ? (data.clicks / data.impr) * 100 : 0;
      const cpa = data.conversions > 0 ? data.cost / data.conversions : 0;
      
      let qualityScore = 50;
      if (ctr > 0.5) qualityScore += 20;
      if (ctr > 1.0) qualityScore += 10;
      if (data.conversions > 0) qualityScore += 20;
      if (cpa > 0 && cpa < 100) qualityScore += 10;
      qualityScore = Math.min(100, qualityScore);

      placements.push({
        placement,
        type: data.type,
        topic: data.topic,
        impressions: data.impr,
        clicks: data.clicks,
        ctr,
        conversions: data.conversions,
        cost: data.cost,
        cpa,
        qualityScore,
      });
    });

    const topics: TopicPerformance[] = [];
    topicMap.forEach((data, topic) => {
      topics.push({
        topic,
        impressions: data.impr,
        clicks: data.clicks,
        ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
        conversions: data.conversions,
        cost: data.cost,
        placementCount: data.count,
      });
    });

    const sortedPlacements = placements.sort((a, b) => b.conversions - a.conversions);
    const totalQuality = sortedPlacements.reduce((sum, p) => sum + p.qualityScore, 0);
    const avgQualityScore = sortedPlacements.length > 0 ? totalQuality / sortedPlacements.length : 0;
    const blocklistCandidates = sortedPlacements.filter(p => p.qualityScore < 30 && p.impressions > 100).slice(0, 20);

    return {
      topPlacements: sortedPlacements.slice(0, 20),
      topics: topics.sort((a, b) => b.conversions - a.conversions).slice(0, 15),
      avgQualityScore,
      blocklistCandidates,
    };
  }

  private analyzeTimeLocation(items: TimeLocationItem[]) {
    const dayMap = new Map<string, any>();
    const hourMap = new Map<number, any>();
    const locationMap = new Map<string, any>();

    items.forEach(item => {
      // Day
      const day = item.dayOfWeek || 'Unknown';
      const dayData = dayMap.get(day) || { impr: 0, clicks: 0, conversions: 0, cost: 0 };
      dayData.impr += item.impressions;
      dayData.clicks += item.clicks;
      dayData.conversions += item.conversions;
      dayData.cost += item.cost;
      dayMap.set(day, dayData);

      // Hour
      const hour = item.hourOfDay;
      if (hour >= 0 && hour <= 23) {
        const hourData = hourMap.get(hour) || { impr: 0, clicks: 0, conversions: 0, cost: 0 };
        hourData.impr += item.impressions;
        hourData.clicks += item.clicks;
        hourData.conversions += item.conversions;
        hourData.cost += item.cost;
        hourMap.set(hour, hourData);
      }

      // Location
      const key = item.city || item.region || 'Unknown';
      const locData = locationMap.get(key) || {
        city: item.city,
        region: item.region,
        impr: 0,
        clicks: 0,
        conversions: 0,
        cost: 0,
      };
      locData.impr += item.impressions;
      locData.clicks += item.clicks;
      locData.conversions += item.conversions;
      locData.cost += item.cost;
      locationMap.set(key, locData);
    });

    const dayOrder = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const days: DayPerformance[] = [];
    dayMap.forEach((data, day) => {
      days.push({
        day,
        impressions: data.impr,
        clicks: data.clicks,
        ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
        conversions: data.conversions,
        cost: data.cost,
        cpa: data.conversions > 0 ? data.cost / data.conversions : 0,
      });
    });

    const hours: HourPerformance[] = [];
    for (let h = 0; h < 24; h++) {
      const data = hourMap.get(h);
      if (data) {
        hours.push({
          hour: h,
          impressions: data.impr,
          clicks: data.clicks,
          ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
          conversions: data.conversions,
          cost: data.cost,
        });
      }
    }

    const locations: LocationPerformance[] = [];
    locationMap.forEach((data, location) => {
      locations.push({
        location,
        city: data.city,
        region: data.region,
        impressions: data.impr,
        clicks: data.clicks,
        ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
        conversions: data.conversions,
        cost: data.cost,
        cpa: data.conversions > 0 ? data.cost / data.conversions : 0,
      });
    });

    const sortedDays = days.sort((a, b) => {
      const aIndex = dayOrder.indexOf(a.day);
      const bIndex = dayOrder.indexOf(b.day);
      if (aIndex === -1) return 1;
      if (bIndex === -1) return -1;
      return aIndex - bIndex;
    });

    const bestDayData = days.reduce((best, day) => 
      day.conversions > best.conversions ? day : best
    , days[0] || { day: 'Unknown', conversions: 0 });

    const bestHourData = hours.reduce((best, hour) => 
      hour.conversions > best.conversions ? hour : best
    , hours[0] || { hour: -1, conversions: 0 });

    const sortedLocations = locations.sort((a, b) => b.conversions - a.conversions);
    const topCityData = sortedLocations[0] || { city: 'Unknown' };

    return {
      days: sortedDays,
      hours,
      locations: sortedLocations.slice(0, 20),
      bestDay: bestDayData.day,
      bestHour: bestHourData.hour,
      topCity: topCityData.city,
    };
  }

  private generateRecommendations(report: DemographyAnalysisReport): Recommendation[] {
    const recommendations: Recommendation[] = [];

    if (report.demographics) {
      const topAge = report.demographics.ages[0];
      if (topAge && topAge.conversions > 0) {
        recommendations.push({
          type: 'positive',
          priority: 'high',
          category: 'demographics',
          title: `Best performing age: ${topAge.ageGroup}`,
          description: `${topAge.conversions} conversions at ${topAge.cpa.toFixed(2)} CZK CPA`,
          metric: 'CPA',
          value: topAge.cpa,
        });
      }
    }

    if (report.placements) {
      const lowQualityCount = report.placements.blocklistCandidates.length;
      if (lowQualityCount > 0) {
        recommendations.push({
          type: 'negative',
          priority: 'high',
          category: 'placement',
          title: `${lowQualityCount} low-quality placements detected`,
          description: 'Consider adding to exclusion list',
        });
      }
    }

    if (report.timeLocation) {
      const bestHour = report.timeLocation.bestHour;
      if (bestHour >= 0) {
        recommendations.push({
          type: 'opportunity',
          priority: 'medium',
          category: 'time',
          title: `Peak hour: ${bestHour}:00`,
          description: 'Consider dayparting strategy',
        });
      }
    }

    return recommendations;
  }
}

// ============================================
// MAIN COMPONENT
// ============================================

export default function DemographyAnalyzer() {
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [report, setReport] = useState<DemographyAnalysisReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFileSelect = async (files: FileList) => {
    const newFiles: UploadedFile[] = Array.from(files).map(file => ({
      file,
      type: 'unknown',
      parsed: false,
    }));

    setUploadedFiles(prev => [...prev, ...newFiles]);
  };

  const removeFile = (index: number) => {
    setUploadedFiles(prev => prev.filter((_, i) => i !== index));
  };

  const analyzeFiles = async () => {
    if (uploadedFiles.length === 0) {
      setError('Please upload at least one CSV file');
      return;
    }

    setIsProcessing(true);
    setError(null);
    setReport(null);

    try {
      const detector = new CSVTypeDetector();
      let demographics: DemographicItem[] | null = null;
      let placements: PlacementItem[] | null = null;
      let timeLocation: TimeLocationItem[] | null = null;
      let dateRange = 'Unknown';

      for (const uploadedFile of uploadedFiles) {
        const text = await uploadedFile.file.text();
        const type = detector.detectType(text);

        console.log(`📄 File: ${uploadedFile.file.name} → Type: ${type}`);

        if (type === 'demographics') {
          const parser = new DemographicsParser();
          const result = parser.parse(text);
          demographics = result.items;
          dateRange = result.dateRange;
        } else if (type === 'placements') {
          const parser = new PlacementsParser();
          const result = parser.parse(text);
          placements = result.items;
          if (dateRange === 'Unknown') dateRange = result.dateRange;
        } else if (type === 'time_location') {
          const parser = new TimeLocationParser();
          const result = parser.parse(text);
          timeLocation = result.items;
          if (dateRange === 'Unknown') dateRange = result.dateRange;
        }
      }

      if (!demographics && !placements && !timeLocation) {
        throw new Error('No valid data found in uploaded files');
      }

      const analyzer = new DemographyAnalyzerEngine();
      const analysisReport = analyzer.analyze(demographics, placements, timeLocation, dateRange);

      setReport(analysisReport);
    } catch (err: any) {
      setError(err.message || 'Failed to process files');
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

  const getCPAColor = (cpa: number): string => {
    if (cpa === 0) return 'text-slate-400';
    if (cpa < 50) return 'text-emerald-400';
    if (cpa < 100) return 'text-yellow-400';
    return 'text-red-400';
  };

  return (
    <div className="min-h-screen bg-slate-950 py-12 px-4">
      <div className="max-w-7xl mx-auto">
        <div className="mb-8 text-center">
          <h1 className="text-5xl font-black text-white mb-4">
            👥 Demography & Placement Analyzer
          </h1>
          <p className="text-xl text-slate-400">
            Multi-dimensional analysis: Demographics, Placements, Time & Location
          </p>
        </div>

        {!report && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
            <h2 className="text-2xl font-bold text-white mb-4">Upload CSV Files</h2>
            <p className="text-slate-400 mb-6">
              Upload 1-3 CSV files from Google Ads custom reports
            </p>

            <div className="space-y-4 mb-6">
              {uploadedFiles.map((file, idx) => (
                <div key={idx} className="flex items-center justify-between p-4 bg-slate-800/50 rounded-lg border border-slate-700">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">📄</span>
                    <div>
                      <div className="text-sm font-medium text-white">{file.file.name}</div>
                      <div className="text-xs text-slate-500">
                        {(file.file.size / 1024).toFixed(1)} KB
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => removeFile(idx)}
                    className="px-3 py-1 text-sm text-red-400 hover:text-red-300 transition-colors"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>

            <div className="border-2 border-dashed border-slate-700 rounded-xl p-12 text-center mb-6">
              <div className="text-6xl mb-4">📊</div>
              <p className="text-lg font-medium text-white mb-2">
                Drop CSV files here or click to browse
              </p>
              <p className="text-sm text-slate-400 mb-6">
                Demographics, Placements, or Time/Location reports
              </p>
              <label className="inline-block px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg cursor-pointer transition-colors">
                Browse Files
                <input
                  type="file"
                  accept=".csv"
                  multiple
                  onChange={(e) => {
                    if (e.target.files) {
                      handleFileSelect(e.target.files);
                    }
                  }}
                  className="hidden"
                />
              </label>
            </div>

            {uploadedFiles.length > 0 && (
              <div className="flex justify-center">
                <button
                  onClick={analyzeFiles}
                  disabled={isProcessing}
                  className="px-8 py-4 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-700 text-white font-bold rounded-lg transition-colors text-lg"
                >
                  {isProcessing ? 'Analyzing...' : `Analyze ${uploadedFiles.length} File${uploadedFiles.length > 1 ? 's' : ''}`}
                </button>
              </div>
            )}

            {isProcessing && (
              <div className="mt-6 p-4 bg-blue-950/20 border border-blue-900/50 rounded-lg">
                <div className="flex items-center gap-3">
                  <div className="animate-spin w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full"></div>
                  <span className="text-blue-400 font-medium">Processing files...</span>
                </div>
              </div>
            )}

            <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 bg-slate-800/50 rounded-lg border border-slate-700">
                <div className="text-2xl mb-2">👥</div>
                <div className="text-sm font-bold text-white mb-1">Demographics</div>
                <div className="text-xs text-slate-400">Age, Gender, Device</div>
              </div>
              <div className="p-4 bg-slate-800/50 rounded-lg border border-slate-700">
                <div className="text-2xl mb-2">📍</div>
                <div className="text-sm font-bold text-white mb-1">Placements</div>
                <div className="text-xs text-slate-400">Websites, Topics</div>
              </div>
              <div className="p-4 bg-slate-800/50 rounded-lg border border-slate-700">
                <div className="text-2xl mb-2">⏰</div>
                <div className="text-sm font-bold text-white mb-1">Time & Location</div>
                <div className="text-xs text-slate-400">Day, Hour, City</div>
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-8 p-6 bg-red-950/20 border-2 border-red-900/50 rounded-xl">
            <div className="flex items-start gap-4">
              <span className="text-3xl">❌</span>
              <div>
                <h3 className="text-xl font-bold text-red-400 mb-2">Processing Error</h3>
                <p className="text-red-300">{error}</p>
              </div>
            </div>
          </div>
        )}

        {report && (
          <div className="space-y-8">
            <div className="flex justify-between items-center">
              <div>
                <div className="text-sm text-slate-400">Analysis Report</div>
                <div className="text-lg font-bold text-white">{report.dateRange}</div>
              </div>
              <button
                onClick={() => {
                  setReport(null);
                  setUploadedFiles([]);
                  setError(null);
                }}
                className="px-6 py-3 bg-slate-800 hover:bg-slate-700 text-white rounded-lg border border-slate-700 transition-colors"
              >
                🔄 New Analysis
              </button>
            </div>

            {/* DEMOGRAPHICS SECTION */}
            {report.demographics && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
                <h2 className="text-2xl font-bold text-white mb-6">
                  👥 Demographics Performance
                </h2>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
                  {/* AGE */}
                  <div>
                    <h3 className="text-lg font-bold text-white mb-4">Age Groups</h3>
                    <div className="space-y-3">
                      {report.demographics.ages.slice(0, 6).map((age, idx) => (
                        <div key={idx} className="p-4 bg-slate-800/50 rounded-lg">
                          <div className="flex justify-between items-center mb-2">
                            <span className="font-semibold text-white">{age.ageGroup}</span>
                            <span className={`font-bold ${getCPAColor(age.cpa)}`}>
                              {age.cpa > 0 ? formatCurrency(age.cpa) : '--'}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-xs">
                            <div>
                              <div className="text-slate-500">Conversions</div>
                              <div className="text-white font-semibold">{formatNumber(age.conversions)}</div>
                            </div>
                            <div>
                              <div className="text-slate-500">CTR</div>
                              <div className="text-white">{formatPercent(age.ctr)}</div>
                            </div>
                            <div>
                              <div className="text-slate-500">Impressions</div>
                              <div className="text-slate-400">{formatNumber(age.impressions)}</div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* GENDER */}
                  <div>
                    <h3 className="text-lg font-bold text-white mb-4">Gender Split</h3>
                    <div className="space-y-3">
                      {report.demographics.genders.map((gender, idx) => (
                        <div key={idx} className="p-4 bg-slate-800/50 rounded-lg">
                          <div className="flex justify-between items-center mb-2">
                            <span className="font-semibold text-white">
                              {gender.gender === 'Male' ? '👨 Male' : gender.gender === 'Female' ? '👩 Female' : '❓ Unknown'}
                            </span>
                            <span className={`font-bold ${getCPAColor(gender.cpa)}`}>
                              {gender.cpa > 0 ? formatCurrency(gender.cpa) : '--'}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-xs">
                            <div>
                              <div className="text-slate-500">Conversions</div>
                              <div className="text-white font-semibold">{formatNumber(gender.conversions)}</div>
                            </div>
                            <div>
                              <div className="text-slate-500">CTR</div>
                              <div className="text-white">{formatPercent(gender.ctr)}</div>
                            </div>
                            <div>
                              <div className="text-slate-500">Cost</div>
                              <div className="text-slate-400">{formatCurrency(gender.cost)}</div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {report.demographics.bestSegment && (
                  <div className="p-6 bg-emerald-950/20 border border-emerald-900/50 rounded-lg">
                    <div className="flex items-start gap-3">
                      <span className="text-2xl">🎯</span>
                      <div>
                        <div className="font-bold text-emerald-400 mb-1">Best Segment</div>
                        <div className="text-white">{report.demographics.bestSegment}</div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* PLACEMENTS SECTION */}
            {report.placements && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
                <h2 className="text-2xl font-bold text-white mb-6">
                  📍 Placement Performance
                </h2>

                <div className="mb-6">
                  <div className="text-sm text-slate-400 mb-2">Average Quality Score</div>
                  <div className="text-4xl font-black text-blue-400">
                    {report.placements.avgQualityScore.toFixed(0)}/100
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-700">
                        <th className="text-left py-3 px-4 text-slate-400 font-semibold">Placement</th>
                        <th className="text-right py-3 px-4 text-slate-400 font-semibold">Conv.</th>
                        <th className="text-right py-3 px-4 text-slate-400 font-semibold">CTR</th>
                        <th className="text-right py-3 px-4 text-slate-400 font-semibold">Quality</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.placements.topPlacements.slice(0, 10).map((p, idx) => (
                        <tr key={idx} className="border-b border-slate-800 hover:bg-slate-800/50">
                          <td className="py-3 px-4 text-white max-w-md truncate">{p.placement}</td>
                          <td className="py-3 px-4 text-right text-emerald-400">{formatNumber(p.conversions)}</td>
                          <td className="py-3 px-4 text-right text-slate-300">{formatPercent(p.ctr)}</td>
                          <td className="py-3 px-4 text-right">
                            <span className={p.qualityScore >= 70 ? 'text-emerald-400' : p.qualityScore >= 50 ? 'text-yellow-400' : 'text-red-400'}>
                              {p.qualityScore.toFixed(0)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TIME & LOCATION SECTION */}
            {report.timeLocation && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
                <h2 className="text-2xl font-bold text-white mb-6">
                  ⏰ Time & Location Performance
                </h2>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                  {/* DAYS */}
                  <div>
                    <h3 className="text-lg font-bold text-white mb-4">Day of Week</h3>
                    <div className="space-y-2">
                      {report.timeLocation.days.map((day, idx) => (
                        <div key={idx} className="flex items-center justify-between p-3 bg-slate-800/50 rounded-lg">
                          <span className="text-white font-medium">{day.day}</span>
                          <div className="text-right">
                            <div className="text-emerald-400 font-semibold">{formatNumber(day.conversions)}</div>
                            <div className="text-xs text-slate-500">{formatPercent(day.ctr)} CTR</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* TOP CITIES */}
                  <div>
                    <h3 className="text-lg font-bold text-white mb-4">Top Locations</h3>
                    <div className="space-y-2">
                      {report.timeLocation.locations.slice(0, 7).map((loc, idx) => (
                        <div key={idx} className="flex items-center justify-between p-3 bg-slate-800/50 rounded-lg">
                          <span className="text-white font-medium">{loc.city}</span>
                          <div className="text-right">
                            <div className="text-emerald-400 font-semibold">{formatNumber(loc.conversions)}</div>
                            <div className="text-xs text-slate-500">{formatCurrency(loc.cpa)} CPA</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {report.timeLocation.bestHour >= 0 && (
                  <div className="mt-6 p-4 bg-blue-950/20 border border-blue-900/50 rounded-lg">
                    <div className="flex items-center gap-3">
                      <span className="text-2xl">⏰</span>
                      <div>
                        <div className="font-bold text-blue-400">Peak Hour: {report.timeLocation.bestHour}:00</div>
                        <div className="text-sm text-slate-400">Best performing time of day</div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* RECOMMENDATIONS */}
            {report.recommendations.length > 0 && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8">
                <h2 className="text-2xl font-bold text-white mb-6">
                  💡 Recommendations
                </h2>

                <div className="space-y-4">
                  {report.recommendations.map((rec, idx) => {
                    const colors = {
                      positive: { bg: 'bg-emerald-950/20', border: 'border-emerald-900/50', icon: '✅' },
                      negative: { bg: 'bg-red-950/20', border: 'border-red-900/50', icon: '⚠️' },
                      opportunity: { bg: 'bg-blue-950/20', border: 'border-blue-900/50', icon: '💡' },
                    };
                    const style = colors[rec.type];

                    return (
                      <div key={idx} className={`p-6 rounded-lg border ${style.bg} ${style.border}`}>
                        <div className="flex items-start gap-4">
                          <span className="text-3xl">{style.icon}</span>
                          <div className="flex-1">
                            <div className="flex items-center gap-3 mb-2">
                              <h3 className="font-bold text-white">{rec.title}</h3>
                              <span className={`px-2 py-1 text-xs rounded ${
                                rec.priority === 'high' ? 'bg-red-900/50 text-red-300' :
                                rec.priority === 'medium' ? 'bg-yellow-900/50 text-yellow-300' :
                                'bg-slate-700 text-slate-300'
                              }`}>
                                {rec.priority}
                              </span>
                            </div>
                            <p className="text-slate-300">{rec.description}</p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
