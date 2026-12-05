export type BarcodeType = 'INTERNAL_LOCAL' | 'FACTORY_EAN13';

export interface BarcodeRecord {
  barcode: string;
  type: BarcodeType;
  country: 'UZ' | 'RU' | 'UA' | 'INT' | 'UZ-LOC';
}

export interface MedicineItem {
  id: number;
  sku: string;
  name: string;
  category: 'Dori vositasi' | 'Infuzion eritma' | 'Tibbiy sarflov vositasi' | 'Antiseptik va dezinfeksiya' | 'Fitoterapiya';
  unit: string;
  stock: number;
  price: number;
  total_value: number;
  mxik: string;
  barcodes: BarcodeRecord[];
}
