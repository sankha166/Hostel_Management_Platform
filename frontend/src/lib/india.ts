/** India states / UTs → major districts & cities (owners can type a custom one too). */
export const INDIA: Record<string, string[]> = {
  "Andhra Pradesh": ["Visakhapatnam", "Vijayawada (NTR)", "Guntur", "Nellore", "Tirupati", "Kurnool", "Kakinada", "Anantapur"],
  "Arunachal Pradesh": ["Itanagar (Papum Pare)", "Tawang", "Pasighat (East Siang)", "Ziro (Lower Subansiri)"],
  "Assam": ["Kamrup Metropolitan (Guwahati)", "Dibrugarh", "Jorhat", "Silchar (Cachar)", "Tezpur (Sonitpur)", "Nagaon"],
  "Bihar": ["Patna", "Gaya", "Muzaffarpur", "Bhagalpur", "Darbhanga", "Purnia", "Ara (Bhojpur)"],
  "Chhattisgarh": ["Raipur", "Bilaspur", "Durg-Bhilai", "Korba", "Rajnandgaon", "Jagdalpur (Bastar)"],
  "Goa": ["North Goa (Panaji)", "South Goa (Margao)"],
  "Gujarat": ["Ahmedabad", "Surat", "Vadodara", "Rajkot", "Gandhinagar", "Bhavnagar", "Anand", "Jamnagar"],
  "Haryana": ["Gurugram", "Faridabad", "Panipat", "Ambala", "Karnal", "Hisar", "Rohtak", "Sonipat", "Kurukshetra"],
  "Himachal Pradesh": ["Shimla", "Kangra (Dharamshala)", "Mandi", "Solan", "Kullu", "Hamirpur"],
  "Jharkhand": ["Ranchi", "Jamshedpur (East Singhbhum)", "Dhanbad", "Bokaro", "Hazaribagh", "Deoghar"],
  "Karnataka": ["Bengaluru Urban", "Mysuru", "Mangaluru (Dakshina Kannada)", "Hubballi-Dharwad", "Belagavi", "Kalaburagi", "Udupi (Manipal)", "Tumakuru"],
  "Kerala": ["Thiruvananthapuram", "Kochi (Ernakulam)", "Kozhikode", "Thrissur", "Kollam", "Kannur", "Kottayam", "Palakkad"],
  "Madhya Pradesh": ["Indore", "Bhopal", "Jabalpur", "Gwalior", "Ujjain", "Sagar", "Rewa"],
  "Maharashtra": ["Mumbai City", "Mumbai Suburban", "Pune", "Thane", "Nagpur", "Nashik", "Aurangabad (Chh. Sambhajinagar)", "Navi Mumbai", "Kolhapur", "Solapur"],
  "Manipur": ["Imphal West", "Imphal East", "Thoubal", "Churachandpur"],
  "Meghalaya": ["East Khasi Hills (Shillong)", "West Garo Hills (Tura)", "Ri Bhoi"],
  "Mizoram": ["Aizawl", "Lunglei", "Champhai"],
  "Nagaland": ["Kohima", "Dimapur", "Mokokchung"],
  "Odisha": ["Khordha (Bhubaneswar)", "Cuttack", "Ganjam (Berhampur)", "Sambalpur", "Rourkela (Sundargarh)", "Puri", "Balasore"],
  "Punjab": ["Ludhiana", "Amritsar", "Jalandhar", "Patiala", "Mohali (SAS Nagar)", "Bathinda"],
  "Rajasthan": ["Jaipur", "Kota", "Jodhpur", "Udaipur", "Ajmer", "Bikaner", "Alwar", "Sikar"],
  "Sikkim": ["Gangtok (East Sikkim)", "Namchi (South Sikkim)"],
  "Tamil Nadu": ["Chennai", "Coimbatore", "Madurai", "Tiruchirappalli", "Salem", "Vellore", "Tirunelveli", "Chengalpattu"],
  "Telangana": ["Hyderabad", "Rangareddy", "Medchal-Malkajgiri", "Warangal", "Karimnagar", "Nizamabad", "Khammam"],
  "Tripura": ["West Tripura (Agartala)", "Gomati", "North Tripura"],
  "Uttar Pradesh": ["Lucknow", "Gautam Buddha Nagar (Noida)", "Ghaziabad", "Kanpur Nagar", "Prayagraj", "Varanasi", "Agra", "Meerut", "Aligarh", "Gorakhpur"],
  "Uttarakhand": ["Dehradun", "Haridwar", "Nainital (Haldwani)", "Udham Singh Nagar", "Pauri Garhwal"],
  "West Bengal": ["Kolkata", "North 24 Parganas", "South 24 Parganas", "Howrah", "Hooghly", "Nadia", "Paschim Bardhaman (Durgapur)", "Darjeeling (Siliguri)", "Purba Medinipur", "Paschim Medinipur (Kharagpur)"],
  "Andaman and Nicobar Islands": ["South Andaman (Port Blair)", "North and Middle Andaman", "Nicobar"],
  "Chandigarh": ["Chandigarh"],
  "Dadra and Nagar Haveli and Daman and Diu": ["Dadra and Nagar Haveli (Silvassa)", "Daman", "Diu"],
  "Delhi": ["New Delhi", "North Delhi", "South Delhi", "East Delhi", "West Delhi", "Central Delhi", "North West Delhi", "South West Delhi", "Shahdara"],
  "Jammu and Kashmir": ["Srinagar", "Jammu", "Anantnag", "Baramulla", "Udhampur"],
  "Ladakh": ["Leh", "Kargil"],
  "Lakshadweep": ["Kavaratti"],
  "Puducherry": ["Puducherry", "Karaikal", "Mahe", "Yanam"],
};

export const STATES = Object.keys(INDIA).sort();

/** Short city label from a district option, e.g. "Khordha (Bhubaneswar)" → "Bhubaneswar". */
export function cityFromDistrict(d: string): string {
  const m = d.match(/\(([^)]+)\)/);
  return (m ? m[1] : d).replace(/^(.*) (City|Urban|Suburban|Metropolitan)$/, "$1").trim();
}

export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PIN_RE = /^[1-9][0-9]{5}$/;
export const PHONE_RE = /^(\+91[\s-]?)?[6-9][0-9]{4}[\s-]?[0-9]{5}$/;
