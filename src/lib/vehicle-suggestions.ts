/**
 * Sugestões para o cadastro: nomes de marcas e modelos conhecidos no Brasil, por tipo de veículo. São só atalhos de
 * digitação; qualquer marca ou modelo pode ser escrito à mão, e nenhum dado técnico sai daqui.
 */
import type { VehicleType } from "@/lib/types";

type Brands = Record<string, readonly string[]>;

const CARS: Brands = {
  "BMW": ["Série 1", "Série 3", "X1", "X3", "iX", "iX1", "i4"], "BYD": ["Dolphin", "Dolphin Mini", "Dolphin Plus", "King", "Seal", "Song Plus", "Song Pro", "Yuan Plus", "Yuan Pro"],
  "Caoa Chery": ["Arrizo 6", "iCar", "Tiggo 5X", "Tiggo 7", "Tiggo 8"], "Chevrolet": ["Agile", "Astra", "Bolt", "Celta", "Cobalt", "Corsa", "Cruze", "Equinox", "Onix", "Onix Plus", "Prisma", "Spin", "Tracker", "Vectra"],
  "Citroën": ["Aircross", "Basalt", "C3", "C4 Cactus", "C4 Lounge"], "Fiat": ["500e", "Argo", "Cronos", "Doblò", "Fastback", "Grand Siena", "Idea", "Mobi", "Palio", "Pulse", "Punto", "Siena", "Uno"],
  "Ford": ["Bronco Sport", "EcoSport", "Fiesta", "Focus", "Fusion", "Ka", "Mustang Mach-E", "Territory"], "GWM": ["Haval H6", "Ora 03", "Tank 300"], "Honda": ["City", "Civic", "CR-V", "Fit", "HR-V", "WR-V", "ZR-V"],
  "Hyundai": ["Creta", "HB20", "HB20S", "i30", "Ioniq 5", "ix35", "Kona", "Tucson"], "JAC": ["E-JS1", "E-JS4", "T40"], "Jeep": ["Commander", "Compass", "Renegade", "Wrangler"],
  "Kia": ["Cerato", "EV5", "Niro", "Picanto", "Sorento", "Soul", "Sportage"], "Mercedes-Benz": ["Classe A", "Classe C", "EQA", "EQB", "GLA", "GLC"], "Mitsubishi": ["ASX", "Eclipse Cross", "Lancer", "Outlander", "Pajero"],
  "Nissan": ["Kicks", "Leaf", "March", "Sentra", "Versa"], "Peugeot": ["2008", "207", "208", "3008", "e-2008", "e-208"], "Renault": ["Captur", "Clio", "Duster", "Fluence", "Kardian", "Kwid", "Kwid E-Tech", "Logan", "Megane E-Tech", "Sandero", "Stepway"],
  "Toyota": ["Corolla", "Corolla Cross", "Etios", "Hilux SW4", "Prius", "RAV4", "Yaris"], "Volkswagen": ["Fox", "Gol", "Golf", "Jetta", "Nivus", "Polo", "T-Cross", "Taos", "Tiguan", "up!", "Virtus", "Voyage"], "Volvo": ["C40", "EX30", "XC40", "XC60", "XC90"],
};
const PICKUPS: Brands = {
  "BYD": ["Shark"], "Chevrolet": ["Montana", "S10", "Silverado"], "Fiat": ["Strada", "Titano", "Toro"], "Ford": ["F-150", "Maverick", "Ranger"], "Mitsubishi": ["L200 Triton", "Triton"],
  "Nissan": ["Frontier"], "Ram": ["1500", "2500", "3500", "Rampage"], "Renault": ["Oroch"], "Toyota": ["Hilux"], "Volkswagen": ["Amarok", "Saveiro"],
};
const MOTORCYCLES: Brands = {
  "Avelloz": ["AZ1"], "Bajaj": ["Dominar 160", "Dominar 200", "Dominar 400"], "BMW": ["CE 04", "F 850 GS", "G 310 GS", "G 310 R", "R 1250 GS", "R 1300 GS", "S 1000 RR"], "Dafra": ["Citycom", "Cruisym", "NH 190"],
  "Ducati": ["Diavel", "Monster", "Multistrada", "Scrambler"], "Harley-Davidson": ["Fat Bob", "Fat Boy", "Iron 883", "Road Glide"], "Haojue": ["Chopper Road", "DK 150", "DR 160", "Lindy"],
  "Honda": ["Africa Twin", "Biz", "CB 300F Twister", "CB 500F", "CB 650R", "CBR 650R", "CG 160", "Elite 125", "NC 750X", "NXR 160 Bros", "PCX", "Pop 110i", "Sahara 300", "XL 750 Transalp", "XRE 190"],
  "Kawasaki": ["Ninja 400", "Ninja 650", "Versys 650", "Vulcan S", "Z400", "Z650", "Z900"], "Kymco": ["Downtown"], "Royal Enfield": ["Classic 350", "Continental GT 650", "Himalayan", "Hunter 350", "Interceptor 650", "Meteor 350"],
  "Shineray": ["Jet 50", "SHE S", "Worker"], "Suzuki": ["Burgman", "GSX-S750", "Hayabusa", "V-Strom 650"], "Triumph": ["Bonneville", "Scrambler 400 X", "Speed 400", "Tiger 900", "Trident 660"], "Voltz": ["EV1", "EV1 Sport", "EVS"], "Vammo": [],
  "Watts": ["W125"], "Yamaha": ["Crosser 150", "Factor 125", "Factor 150", "Fazer FZ15", "Fazer FZ25", "Fluo", "Lander 250", "MT-03", "MT-07", "MT-09", "Neo's", "NMAX", "R3", "XMAX"],
};
const VANS: Brands = {
  "BYD": ["eT3"], "Citroën": ["Berlingo", "Jumper", "Jumpy"], "Fiat": ["Ducato", "Fiorino", "Scudo"], "Ford": ["E-Transit", "Transit"], "Hyundai": ["HR"], "Iveco": ["Daily"], "JAC": ["E-JV5.5", "iEV 750V"], "Kia": ["Bongo"],
  "Mercedes-Benz": ["eSprinter", "Sprinter", "Vito"], "Peugeot": ["Boxer", "e-Expert", "Expert", "Partner Rapid"], "Renault": ["Kangoo", "Kangoo E-Tech", "Master"], "Volkswagen": ["Kombi"],
};
const TRUCKS: Brands = {
  "Agrale": ["8700", "10000"], "DAF": ["CF", "XF"], "Ford": ["Cargo 816", "Cargo 1119", "Cargo 2429"], "Hyundai": ["HD 80"], "Iveco": ["Daily", "Hi-Way", "S-Way", "Tector"], "JAC": ["E-JT 12,5", "iEV 1200T"],
  "Mercedes-Benz": ["Accelo", "Actros", "Arocs", "Atego", "Axor"], "Scania": ["G 410", "P 320", "R 450", "R 540", "S 540"], "Volkswagen": ["Constellation", "Delivery", "e-Delivery", "Meteor", "Worker"], "Volvo": ["FH 460", "FH 540", "FM", "FMX", "VM"],
};
const BUSES: Brands = {
  "Agrale": ["MA 15.0"], "BYD": ["D9A", "D9W"], "Iveco": ["10-190", "17-280"], "Marcopolo": ["Attivi", "Paradiso", "Torino", "Viaggio", "Volare"], "Mercedes-Benz": ["eO500U", "LO 916", "O 500", "OF 1721"],
  "Scania": ["F 250", "K 320", "K 450"], "Volkswagen": ["Volksbus 9.160", "Volksbus 17.230", "Volksbus 17.260"], "Volvo": ["B270F", "B340M", "B450R", "BZL"],
};
const JETSKIS: Brands = {
  "Kawasaki": ["Jet Ski STX 160", "Jet Ski Ultra 160", "Jet Ski Ultra 310", "Jet Ski SX-R"],
  "Sea-Doo": ["Explorer Pro", "Fish Pro", "GTI", "GTI SE", "GTR", "GTX", "RXP-X", "RXT-X", "Spark", "Spark Trixx", "Wake Pro"], "Taiga": ["Orca"],
  "Yamaha": ["WaveRunner EX", "WaveRunner FX", "WaveRunner GP", "WaveRunner JetBlaster", "WaveRunner SuperJet", "WaveRunner VX", "WaveRunner VX Cruiser"],
};
const BOATS: Brands = {
  "Bayliner": [], "Coral": [], "Evolve": [], "Fibrafort": ["Focker"], "FS Yachts": [], "Levefort": [], "Mestra": [], "NX Boats": [], "Real Powerboats": [], "Schaefer Yachts": [], "Sea Ray": [], "Triton": [], "Ventura": [],
};
const OTHERS: Brands = { "Case IH": [], "John Deere": [], "Massey Ferguson": [], "New Holland": [], "Polaris": [], "Can-Am": [] };

const BY_TYPE: Record<VehicleType, Brands> = { car: CARS, pickup: PICKUPS, motorcycle: MOTORCYCLES, van: VANS, truck: TRUCKS, bus: BUSES, jetski: JETSKIS, boat: BOATS, other: OTHERS };

/** Marcas e modelos cadastrados pela equipe em Base de veículos entram junto com a lista fixa. */
export interface CatalogModel { make: string; model: string | null; types: VehicleType[] }

const same = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }) === 0;
const unique = (list: string[]) => list.filter((v, i) => list.findIndex((o) => same(o, v)) === i).sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
const fits = (m: CatalogModel, type: VehicleType) => m.types.length === 0 || m.types.includes(type);

export function suggestMakes(type: VehicleType, extra: CatalogModel[] = []): string[] {
  return unique([...Object.keys(BY_TYPE[type]), ...extra.filter((m) => fits(m, type)).map((m) => m.make)]);
}
export function suggestModels(type: VehicleType, make: string, extra: CatalogModel[] = []): string[] {
  const name = make.trim();
  if (!name) return [];
  const brand = Object.entries(BY_TYPE[type]).find(([k]) => same(k, name));
  return unique([...(brand?.[1] ?? []), ...extra.flatMap((m) => (m.model && fits(m, type) && same(m.make, name) ? [m.model] : []))]);
}

const CATEGORY: Record<VehicleType, readonly string[]> = {
  car: ["Hatch", "Sedã", "SUV", "Perua", "Cupê", "Conversível", "Minivan"], motorcycle: ["Street", "Trail", "Scooter", "Naked", "Esportiva", "Custom", "Big trail", "Cub"],
  pickup: ["Cabine simples", "Cabine estendida", "Cabine dupla"], van: ["Furgão", "Passageiros", "Chassi cabine"], truck: ["VUC", "Toco", "Truck", "Bitruck", "Cavalo mecânico"],
  bus: ["Urbano", "Rodoviário", "Micro-ônibus", "Escolar", "Fretamento"], jetski: ["Recreativo", "Turismo", "Performance", "Pesca", "Em pé"], boat: ["Lancha aberta", "Lancha cabinada", "Centro de console", "Bote inflável", "Barco de alumínio", "Pontoon"], other: [],
};
export const suggestCategories = (type: VehicleType): readonly string[] => CATEGORY[type];
export const COLORS = ["Amarelo", "Azul", "Bege", "Branco", "Cinza", "Dourado", "Laranja", "Marrom", "Prata", "Preto", "Rosa", "Roxo", "Verde", "Vermelho", "Vinho"] as const;

const PLACEHOLDER: Record<VehicleType, { make: string; model: string; version: string; engine: string }> = {
  car: { make: "Volkswagen", model: "Gol", version: "1.0 MPI Trendline", engine: "1.0 TSI" }, pickup: { make: "Fiat", model: "Strada", version: "Freedom 1.3", engine: "1.3 Firefly" },
  motorcycle: { make: "Honda", model: "CG 160", version: "Titan", engine: "160 cc" }, van: { make: "Renault", model: "Master", version: "Grand Furgão L3H2", engine: "2.3 dCi" },
  truck: { make: "Scania", model: "R 450", version: "6x2", engine: "13 litros" }, bus: { make: "Mercedes-Benz", model: "OF 1721", version: "Euro 6", engine: "OM 924" },
  jetski: { make: "Sea-Doo", model: "GTI", version: "SE 170", engine: "Rotax 1630" }, boat: { make: "Fibrafort", model: "Focker 210", version: "Open", engine: "Mercury 150 hp, popa" }, other: { make: "John Deere", model: "5075E", version: "", engine: "" },
};
export const vehicleExamples = (type: VehicleType) => PLACEHOLDER[type];
