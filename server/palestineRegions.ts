export interface ReferenceRegion {
  id: string;
  nameAr: string;
  nameEn: string;
  governorateAr: string;
  type: 'governorate' | 'city' | 'town' | 'village' | 'station';
  lat: number;
  lng: number;
  isActive: boolean;
}

/**
 * Authoritative Palestinian Geographic Reference Data (Governorates, Cities, Towns, Villages & Central Serevis Stations).
 * This is strictly geographic reference data (not user, driver, or ride records).
 */
export const PALESTINE_REFERENCE_REGIONS: ReferenceRegion[] = [
  // Governorates & Major Cities
  { id: 'gov-jerusalem', nameAr: 'القدس', nameEn: 'Jerusalem', governorateAr: 'القدس', type: 'governorate', lat: 31.7767, lng: 35.2345, isActive: true },
  { id: 'gov-ramallah', nameAr: 'رام الله والبيرة', nameEn: 'Ramallah & Al-Bireh', governorateAr: 'رام الله والبيرة', type: 'governorate', lat: 31.9038, lng: 35.2034, isActive: true },
  { id: 'gov-nablus', nameAr: 'نابلس', nameEn: 'Nablus', governorateAr: 'نابلس', type: 'governorate', lat: 32.2211, lng: 35.2544, isActive: true },
  { id: 'gov-hebron', nameAr: 'الخليل', nameEn: 'Hebron', governorateAr: 'الخليل', type: 'governorate', lat: 31.5326, lng: 35.0998, isActive: true },
  { id: 'gov-bethlehem', nameAr: 'بيت لحم', nameEn: 'Bethlehem', governorateAr: 'بيت لحم', type: 'governorate', lat: 31.7054, lng: 35.2024, isActive: true },
  { id: 'gov-jenin', nameAr: 'جنين', nameEn: 'Jenin', governorateAr: 'جنين', type: 'governorate', lat: 32.4607, lng: 35.3027, isActive: true },
  { id: 'gov-tulkarm', nameAr: 'طولكرم', nameEn: 'Tulkarm', governorateAr: 'طولكرم', type: 'governorate', lat: 32.3104, lng: 35.0286, isActive: true },
  { id: 'gov-qalqilya', nameAr: 'قلقيلية', nameEn: 'Qalqilya', governorateAr: 'قلقيلية', type: 'governorate', lat: 32.1897, lng: 34.9706, isActive: true },
  { id: 'gov-salfit', nameAr: 'سلفيت', nameEn: 'Salfit', governorateAr: 'سلفيت', type: 'governorate', lat: 32.0850, lng: 35.1820, isActive: true },
  { id: 'gov-tubas', nameAr: 'طوباس والأغوار الشمالية', nameEn: 'Tubas', governorateAr: 'طوباس', type: 'governorate', lat: 32.3211, lng: 35.3694, isActive: true },
  { id: 'gov-jericho', nameAr: 'أريحا والأغوار', nameEn: 'Jericho', governorateAr: 'أريحا والأغوار', type: 'governorate', lat: 31.8611, lng: 35.4618, isActive: true },
  { id: 'gov-gaza', nameAr: 'غزة', nameEn: 'Gaza', governorateAr: 'غزة', type: 'governorate', lat: 31.5017, lng: 34.4668, isActive: true },
  { id: 'gov-north-gaza', nameAr: 'شمال غزة', nameEn: 'North Gaza', governorateAr: 'شمال غزة', type: 'governorate', lat: 31.5515, lng: 34.5020, isActive: true },
  { id: 'gov-deir-al-balah', nameAr: 'دير البلح', nameEn: 'Deir al-Balah', governorateAr: 'دير البلح', type: 'governorate', lat: 31.4171, lng: 34.3508, isActive: true },
  { id: 'gov-khan-yunis', nameAr: 'خان يونس', nameEn: 'Khan Yunis', governorateAr: 'خان يونس', type: 'governorate', lat: 31.3462, lng: 34.3060, isActive: true },
  { id: 'gov-rafah', nameAr: 'رفح', nameEn: 'Rafah', governorateAr: 'رفح', type: 'governorate', lat: 31.2969, lng: 34.2436, isActive: true },

  // Major Towns, Villages & Central Shared-Taxi Stations
  { id: 'st-ramallah-central', nameAr: 'مجمع سرفيس رام الله المركزي', nameEn: 'Ramallah Central Serevis Station', governorateAr: 'رام الله والبيرة', type: 'station', lat: 31.9029, lng: 35.2062, isActive: true },
  { id: 'town-birzeit', nameAr: 'بيرزيت (الجامعة والبلدة)', nameEn: 'Birzeit', governorateAr: 'رام الله والبيرة', type: 'town', lat: 31.9708, lng: 35.1950, isActive: true },
  { id: 'village-abu-qash', nameAr: 'أبو قش', nameEn: 'Abu Qash', governorateAr: 'رام الله والبيرة', type: 'village', lat: 31.9511, lng: 35.1972, isActive: true },
  { id: 'town-silwad', nameAr: 'سلواد', nameEn: 'Silwad', governorateAr: 'رام الله والبيرة', type: 'town', lat: 31.9767, lng: 35.2636, isActive: true },
  { id: 'st-nablus-central', nameAr: 'مجمع سرفيس نابلس التجاري', nameEn: 'Nablus Central Station', governorateAr: 'نابلس', type: 'station', lat: 32.2223, lng: 35.2610, isActive: true },
  { id: 'town-huwara', nameAr: 'حوارة', nameEn: 'Huwara', governorateAr: 'نابلس', type: 'town', lat: 32.1528, lng: 35.2564, isActive: true },
  { id: 'town-beit-furik', nameAr: 'بيت فوريك', nameEn: 'Beit Furik', governorateAr: 'نابلس', type: 'town', lat: 32.1731, lng: 35.3358, isActive: true },
  { id: 'st-hebron-bab-alzawiya', nameAr: 'مجمع الخليل المركزي - باب الزاوية', nameEn: 'Hebron Central Station', governorateAr: 'الخليل', type: 'station', lat: 31.5293, lng: 35.0983, isActive: true },
  { id: 'town-halhul', nameAr: 'حلحول', nameEn: 'Halhul', governorateAr: 'الخليل', type: 'town', lat: 31.5797, lng: 35.1008, isActive: true },
  { id: 'town-dura', nameAr: 'دورا', nameEn: 'Dura', governorateAr: 'الخليل', type: 'town', lat: 31.5067, lng: 35.0281, isActive: true },
  { id: 'town-yatta', nameAr: 'يطا', nameEn: 'Yatta', governorateAr: 'الخليل', type: 'town', lat: 31.4481, lng: 35.0911, isActive: true },
  { id: 'st-bethlehem-bab-aldair', nameAr: 'مجمع بيت لحم المركزي', nameEn: 'Bethlehem Central Station', governorateAr: 'بيت لحم', type: 'station', lat: 31.7036, lng: 35.2069, isActive: true },
  { id: 'city-beit-jala', nameAr: 'بيت جالا', nameEn: 'Beit Jala', governorateAr: 'بيت لحم', type: 'city', lat: 31.7153, lng: 35.1883, isActive: true },
  { id: 'city-beit-sahour', nameAr: 'بيت ساحور', nameEn: 'Beit Sahour', governorateAr: 'بيت لحم', type: 'city', lat: 31.7003, lng: 35.2250, isActive: true },
  { id: 'st-qalandia', nameAr: 'حاجز وموقف قلنديا', nameEn: 'Qalandia Crossing Station', governorateAr: 'القدس', type: 'station', lat: 31.8639, lng: 35.2264, isActive: true },
  { id: 'town-abu-dis', nameAr: 'أبو ديس', nameEn: 'Abu Dis', governorateAr: 'القدس', type: 'town', lat: 31.7628, lng: 35.2603, isActive: true },
  { id: 'town-al-ram', nameAr: 'الرام', nameEn: 'Al-Ram', governorateAr: 'القدس', type: 'town', lat: 31.8528, lng: 35.2328, isActive: true },
  { id: 'st-jenin-central', nameAr: 'مجمع جنين المركزي', nameEn: 'Jenin Central Station', governorateAr: 'جنين', type: 'station', lat: 32.4590, lng: 35.2981, isActive: true },
  { id: 'town-qabatiya', nameAr: 'قباطية', nameEn: 'Qabatiya', governorateAr: 'جنين', type: 'town', lat: 32.4094, lng: 35.2808, isActive: true },
  { id: 'st-tulkarm-central', nameAr: 'مجمع طولكرم المركزي', nameEn: 'Tulkarm Central Station', governorateAr: 'طولكرم', type: 'station', lat: 32.3119, lng: 35.0268, isActive: true },
  { id: 'town-anabta', nameAr: 'عنبتا', nameEn: 'Anabta', governorateAr: 'طولكرم', type: 'town', lat: 32.3069, lng: 35.1200, isActive: true },
  { id: 'st-jericho-central', nameAr: 'مجمع أريحا واستراحة المسافرين', nameEn: 'Jericho Central Station', governorateAr: 'أريحا والأغوار', type: 'station', lat: 31.8576, lng: 35.4622, isActive: true },
];
