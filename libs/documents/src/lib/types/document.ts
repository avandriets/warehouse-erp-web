import type { AdjustmentReason, Product, Unit, Warehouse } from '@warehouse/master-data';

export type DocumentKind = 'stock-receipts' | 'stock-write-offs';

export type DocumentStatus = 'DRAFT' | 'POSTED';

export interface DocumentsConfig {
  apiUrl: string;
  hasPermission: (permission: string) => boolean;
}

export interface DocumentHeader {
  id: string;
  document_date: string;
  auto_number: number;
  number: string;
  author_id: string;
  warehouse_id: string;
  comment: string | null;
  status: DocumentStatus;
  created_at: string;
  updated_at: string;
  reason_id?: string;
}

export interface DocumentLineInput {
  id: string;
  product_id: string;
  quantity: string;
  unit_id: string;
  line_number: number;
  price?: string;
}

export interface DocumentLine extends DocumentLineInput {
  document_id: string;
  created_at: string;
  updated_at: string;
  amount?: string;
}

export interface StockDocument {
  header: DocumentHeader;
  lines: DocumentLine[];
}

export interface DocumentPayload {
  header: {
    id?: string;
    document_date: string;
    warehouse_id: string;
    comment: string | null;
    reason_id?: string;
  };
  lines: DocumentLineInput[];
}

export interface DocumentsQuery {
  q?: string;
  warehouse_id?: string;
  status?: DocumentStatus;
  date_from?: string;
  date_to?: string;
  limit: number;
  offset: number;
}

export interface DocumentPage {
  items: DocumentHeader[];
  total: number;
}

export type NamedReference = Pick<AdjustmentReason, 'id' | 'name' | 'active'>;

export type WarehouseReference = Pick<
  Warehouse,
  'id' | 'name' | 'active' | 'address_storage_enabled' | 'tracking_mode'
>;

export type ProductReference = Pick<Product, 'id' | 'name' | 'active' | 'code' | 'storage_unit_id' | 'policy'>;

export type UnitReference = Pick<Unit, 'id' | 'name' | 'active' | 'symbol'>;

export interface DocumentReferences {
  warehouses: WarehouseReference[];
  products: ProductReference[];
  units: UnitReference[];
  reasons: NamedReference[];
}
