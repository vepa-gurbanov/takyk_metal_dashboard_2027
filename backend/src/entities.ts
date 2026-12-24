import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

export type Role = string; // AppRole.key
export type Currency = 'Manat' | 'USD';

const Str = (nullable = false) => Column({ type: 'varchar', nullable });
const Num = (nullable = false) => Column({ type: 'real', nullable });
const Int = (nullable = false) => Column({ type: 'integer', nullable });
const Bool = (def = false) => Column({ type: 'boolean', default: def });

@Entity() export class User {
  @PrimaryGeneratedColumn() id: number;
  @Column({ type: 'varchar', unique: true }) username: string;
  @Str() passwordHash: string;
  @Str() fullName: string;
  @Column({ type: 'varchar', default: 'buyer' }) role: Role;                 // main role (kept for old code); all roles are in `roles`
  @Column({ type: 'simple-json', nullable: true }) roles: string[];       // one user, many roles
  @Bool(true) active: boolean;
  // second login step (2FA): authenticator app (Google Authenticator / Duo Mobile) and/or a code sent to Gmail
  @Str(true) email: string; @Bool(false) emailVerified: boolean;
  @Str(true) totpSecret: string; @Str(true) totpPending: string; @Int(true) totpLastStep: number;
  @Column({ type: 'integer', default: 0 }) sessionVersion: number;          // +1 = every open session of this user ends
  @Bool(false) mustChangePassword: boolean;                                // set by the admin or a published password: nothing else works until changed
  @Column({ type: 'simple-json', nullable: true }) backupCodes: string[];  // sha-256 of unused one-time backup codes
}
/**
 * Standard price of a workshop product, approved by the executives. The price is per unit (m², sany, m...);
 * one set (komplekt) holds setQty units and needs laborHours of work and the listed materials.
 */
@Entity() export class PriceItem {
  @PrimaryGeneratedColumn() id: number;
  @Int() workshopId: number; @Str(true) code: string; @Str() name: string; @Str(true) category: string;
  @Column({ type: 'varchar', default: 'm²' }) unit: string; @Num() price: number; @Column({ type: 'varchar', default: 'USD' }) currency: string;
  @Column({ type: 'varchar', default: '1 komplekt' }) setName: string; @Num() setQty: number;            // units in one set (e.g. 3.8 m²)
  @Num(true) laborHours: number; @Num(true) workers: number; @Num(true) laborRate: number;            // man-hours per set, people, Manat per hour
  @Column({ type: 'simple-json', nullable: true }) materials: { name: string; unit: string; qty: number; price: number }[];   // per set, Manat
  @Num(true) otherCost: number; @Str(true) otherNote: string; @Num(true) fxRate: number;             // other cost per set (Manat); Manat per 1 USD
  @Str(true) note: string;
  @Column({ type: 'varchar', default: 'draft' }) status: string;                                    // draft | pending | approved | rejected
  @Column({ type: 'simple-json', nullable: true }) approved: any;                                    // what was approved last (price, norms)
  @Str(true) approvedAt: string; @Int(true) approvedById: number; @Int(true) createdById: number; @Str(true) updatedAt: string;
  @Column({ type: 'simple-json', nullable: true }) history: { at: string; by: number; action: string; price?: number; note?: string }[];
}
/** a code sent by e-mail: for logging in, or for confirming a new e-mail address */
@Entity() export class LoginCode {
  @PrimaryGeneratedColumn() id: number;
  @Int() userId: number; @Str() purpose: string; @Str(true) email: string;
  @Str() codeHash: string; @Num() expiresAt: number; @Num() sentAt: number; @Column({ type: 'integer', default: 0 }) tries: number;
}
@Entity() export class Workshop {
  @PrimaryGeneratedColumn() id: number;
  @Column({ type: 'varchar', unique: true }) name: string;
  @Str() code: string;
}
@Entity() export class Supplier {
  @PrimaryGeneratedColumn() id: number;
  @Str() name: string; @Str(true) contact: string; @Str(true) phone: string;
  @Str(true) address: string; @Str(true) goods: string; @Str(true) note: string;
}
@Entity() export class Client {
  @PrimaryGeneratedColumn() id: number;
  @Str() name: string; @Str(true) contact: string; @Str(true) phone: string;
  @Str(true) address: string; @Str(true) note: string;
}
@Entity() export class Project {
  @PrimaryGeneratedColumn() id: number;
  @Str() name: string; @Int() workshopId: number; @Int(true) clientId: number;
  @Column({ type: 'varchar', default: 'Taýýarlanýar' }) status: string;
  @Num(true) price: number; @Column({ type: 'varchar', default: 'Manat' }) currency: Currency;
  @Str(true) orderDate: string; @Str(true) dueDate: string; @Str(true) doneDate: string;
  @Num(true) laborManat: number; @Num(true) laborUsd: number; @Str(true) note: string;
}
@Entity() export class Item {           // product code = "H-" + id (4 digits)
  @PrimaryGeneratedColumn() id: number;
  @Str() name: string; @Str(true) unit: string; @Column({ type: 'varchar', default: 'Manat' }) currency: Currency;
  @Num(true) minQty: number;   // reorder level: stock at or below this is "low"
}
@Entity() export class Purchase {
  @PrimaryGeneratedColumn() id: number;
  @Str() requestDate: string;
  @Bool() confirmed: boolean; @Str(true) confirmDate: string;
  @Bool() bought: boolean; @Str(true) purchaseDate: string; @Str(true) invoice: string;
  @Int() workshopId: number;                 // workshop that owns / pays the purchase
  @Int(true) supplierId: number;
  @Int(true) sourceWorkshopId: number;       // set when the goods are taken from another workshop's warehouse (by product code)
  @Int(true) itemId: number;
  @Str() itemName: string; @Str(true) unit: string;
  @Num() qty: number; @Num() price: number; @Column({ type: 'varchar', default: 'Manat' }) currency: Currency;
  @Column({ type: 'varchar', default: 'Nagt' }) payType: string; @Num(true) paid: number;
  @Int(true) buyerId: number;
  @Int(true) projectId: number;              // project that uses the goods
  @Int(true) destWorkshopId: number;         // OR the workshop that receives all goods into its warehouse
  @Num(true) warehouseQty: number;           // part of qty that goes to the warehouse (when projectId is used)
  @Str(true) note: string;
  @Int(true) createdById: number;
  @Int(true) orderId: number; @Int(true) orderItemId: number; @Int(true) receiptId: number;   // set when bought through an order
  @Column({ type: 'varchar', default: 'Iş' }) payAccount: string;   // buyer's account that paid: Iş | Şahsy
  @Int(true) foreignOrderId: number;   // set when the goods came from a foreign order (paid from the foreign cash account)
  @Int(true) mealProductId: number;    // food for the canteen: goes to the Nahar stock, not to Harytlar / warehouse
}
@Entity() export class MoneyRequest {
  @PrimaryGeneratedColumn() id: number;
  @Str() requestDate: string; @Int() personId: number; @Int() workshopId: number;
  @Str(true) reason: string; @Int(true) projectId: number;
  @Num() amount: number; @Column({ type: 'varchar', default: 'Manat' }) currency: Currency;
  @Column({ type: 'varchar', default: 'Iş' }) account: string;   // Iş | Şahsy: which account of the person the money goes to
  @Str(true) giver: string; @Bool() confirmed: boolean; @Str(true) confirmDate: string; @Str(true) note: string;
}
@Entity() export class SupplierPayment {
  @PrimaryGeneratedColumn() id: number;
  @Str() date: string; @Int() supplierId: number; @Int() workshopId: number;
  @Num() amount: number; @Column({ type: 'varchar', default: 'Manat' }) currency: Currency;
  @Int(true) personId: number; @Column({ type: 'varchar', default: 'Iş' }) account: string; @Str(true) method: string; @Str(true) note: string;
}
@Entity() export class WorkshopPayment {
  @PrimaryGeneratedColumn() id: number;
  @Str() date: string; @Int() fromWorkshopId: number; @Int() toWorkshopId: number;
  @Num() amount: number; @Column({ type: 'varchar', default: 'Manat' }) currency: Currency; @Str(true) note: string;
}
@Entity() export class ClientPayment {
  @PrimaryGeneratedColumn() id: number;
  @Str() date: string; @Int(true) clientId: number; @Int() projectId: number;
  @Num() amount: number; @Column({ type: 'varchar', default: 'Manat' }) currency: Currency;
  @Str(true) method: string; @Str(true) note: string;
}
@Entity() export class StockIssue {
  @PrimaryGeneratedColumn() id: number;
  @Str() date: string; @Int() workshopId: number; @Int() itemId: number; @Num() qty: number;
  @Int(true) projectId: number; @Int(true) toWorkshopId: number;
  @Num() unitCost: number; @Column({ type: 'varchar', default: 'Manat' }) currency: Currency;
  @Str(true) receiver: string; @Str(true) note: string;
}
@Entity() export class Asset {
  @PrimaryGeneratedColumn() id: number;
  @Str() name: string; @Str(true) inventoryNo: string; @Str(true) kind: string; @Int() workshopId: number;
  @Str(true) date: string; @Num(true) cost: number; @Column({ type: 'varchar', default: 'Manat' }) currency: Currency;
  @Int(true) personId: number; @Column({ type: 'varchar', default: 'Gowy' }) status: string;
  @Str(true) place: string; @Str(true) note: string;
}
@Entity() export class AppRole {
  @PrimaryGeneratedColumn() id: number;
  @Column({ type: 'varchar', unique: true }) key: string;
  @Str() name: string;
  @Column({ type: 'text', default: '{}' }) perms: string;   // JSON: { page: ['view','add',...] }
  @Int(true) workshopId: number;                            // workshop role: users with it see only this workshop's data
}
@Entity() export class Employee {
  @PrimaryGeneratedColumn() id: number;
  @Str() fullName: string; @Str(true) position: string; @Int() workshopId: number;
  @Str(true) startDate: string; @Str(true) endDate: string;
  @Column({ type: 'varchar', default: 'Aýlyk' }) payType: string;      // Aýlyk | Günlük | Sagatlyk (always Manat)
  @Column({ type: 'real', default: 0 }) rate: number;                   // monthly salary, daily or hourly rate, by payType
  @Column({ type: 'real', nullable: true }) normDays: number;   // empty = the real number of days of each month (28-31)
   @Column({ type: 'real', default: 10 }) normHours: number;
  @Column({ type: 'real', default: 1 }) otCoef: number;                 // overtime coefficient
  @Str(true) phone: string; @Str(true) note: string; @Bool(true) active: boolean;
  @Str(true) exitReason: string;
}
/** One row per employee and day that differs from the default (default: worked 1 day, up to today). */
@Entity() export class Attendance {
  @PrimaryGeneratedColumn() id: number;
  @Int() employeeId: number; @Str() date: string;
  @Column({ type: 'real', default: 1 }) days: number;                   // 1 worked, 0 absent, 0.5 half day
  @Column({ type: 'real', default: 0 }) overtime: number;               // extra hours
  @Int(true) projectId: number; @Str(true) note: string;
}
@Entity() export class EmployeeAdvance {
  @PrimaryGeneratedColumn() id: number;
  @Int() employeeId: number; @Str() date: string; @Num() amount: number;
  @Str(true) givenBy: string; @Int(true) givenById: number; @Column({ type: 'varchar', default: 'Iş' }) account: string; @Str(true) note: string;
  @Column({ type: 'varchar', default: 'Awans' }) kind: string;           // Awans | Aýlyk (salary payment)
}
/** Bonus (+) or deduction (-) for an employee. */
@Entity() export class EmployeeAdjust {
  @PrimaryGeneratedColumn() id: number;
  @Int() employeeId: number; @Str() date: string; @Num() amount: number;
  @Column({ type: 'varchar', default: 'Goşmaça' }) kind: string;          // Goşmaça (+) | Tutum (-)
  @Str(true) note: string;
}
/** A purchase request ("talap") written by one person: many item lines, one page. */
@Entity() export class Order {
  @PrimaryGeneratedColumn() id: number;
  @Int() workshopId: number; @Int() createdById: number; @Str() date: string; @Str(true) note: string;
}
@Entity() export class OrderItem {
  @PrimaryGeneratedColumn() id: number;
  @Int() orderId: number; @Str() itemName: string; @Str(true) unit: string; @Num() qty: number;
  @Int(true) projectId: number; @Int(true) destWorkshopId: number; @Num(true) warehouseQty: number; @Str(true) note: string;
  @Int(true) mealProductId: number;   // canteen food (Nahar ammary)
  @Column({ type: 'varchar', default: 'pending' }) status: string;   // pending | confirmed | denied (bought is worked out from the receipts)
  @Int(true) decidedById: number; @Str(true) decidedDate: string; @Str(true) denyReason: string;
}
/** One purchase document (supplier + invoice) inside an order. Its lines are Purchase rows. */
@Entity() export class Receipt {
  @PrimaryGeneratedColumn() id: number;
  @Int() orderId: number; @Int(true) supplierId: number; @Str(true) invoiceNo: string; @Str() date: string;
  @Column({ type: 'varchar', default: 'Manat' }) currency: Currency; @Column({ type: 'varchar', default: 'Nagt' }) payType: string; @Num(true) paid: number;
  @Int(true) buyerId: number; @Column({ type: 'varchar', default: 'Iş' }) payAccount: string; @Str(true) note: string;
}
@Entity() export class ReceiptImage {
  @PrimaryGeneratedColumn() id: number;
  @Int() receiptId: number; @Int() orderId: number; @Str() filename: string; @Str(true) originalName: string; @Str(true) mime: string;
  @Int(true) size: number; @Str() uploadedAt: string; @Int(true) uploadedById: number;
}
/** A stage (tapgyr) of a project, with planned and real dates. */
@Entity() export class ProjectStage {
  @PrimaryGeneratedColumn() id: number;
  @Int() projectId: number; @Str() name: string; @Int() sort: number;
  @Str(true) plannedStart: string; @Str(true) plannedEnd: string; @Str(true) actualStart: string; @Str(true) actualEnd: string;
  @Num(true) progress: number; @Str(true) note: string;
  @Str(true) delayReason: string; @Str(true) delayReasonDate: string;   // why the stage is late (gijikmäniň sebäbi) and when it was written
}
/** Monthly overhead ("Goşmaça": rent, gas, electricity...) or service ("Hyzmat": repairs, maintenance), may be charged to a project. */
@Entity() export class Expense {
  @PrimaryGeneratedColumn() id: number;
  @Str() date: string; @Str(true) forMonth: string;            // forMonth = YYYY-MM it belongs to (empty = month of date)
  @Int() workshopId: number; @Column({ type: 'varchar', default: 'Goşmaça' }) kind: string;   // Goşmaça | Hyzmat
  @Str() category: string; @Str(true) title: string;
  @Num() amount: number; @Column({ type: 'varchar', default: 'Manat' }) currency: Currency;
  @Int(true) projectId: number;                                // only for services
  @Int(true) paidById: number; @Column({ type: 'varchar', default: 'Iş' }) payAccount: string;   // when a person paid from his own kassa
  @Str(true) note: string;
}
@Entity() export class ForeignFactory {
  @PrimaryGeneratedColumn() id: number;
  @Str() name: string; @Str(true) country: string; @Str(true) city: string; @Str(true) products: string; @Str(true) contact: string; @Str(true) phone: string; @Str(true) note: string;
}
@Entity() export class ForeignOrder {
  @PrimaryGeneratedColumn() id: number;
  @Str() date: string; @Int(true) factoryId: number; @Int(true) responsibleId: number;
  @Column({ type: 'varchar', default: 'Taýýarlanýar' }) status: string; @Column({ type: 'varchar', default: 'USD' }) currency: Currency;
  @Str(true) expectedDate: string; @Str(true) arrivalDate: string; @Str(true) note: string;
}
@Entity() export class ForeignItem {
  @PrimaryGeneratedColumn() id: number;
  @Int() orderId: number; @Str() name: string; @Str(true) unit: string; @Num() qty: number; @Num() price: number;
  @Int(true) destWorkshopId: number; @Int(true) projectId: number;   // what the head office meant it for
  @Str(true) note: string;
}
@Entity() export class ForeignPayment {
  @PrimaryGeneratedColumn() id: number;
  @Int() orderId: number; @Str() date: string; @Str() kind: string;   // Öňünden töleg | Soňky töleg | Ýol / kargo | Gümrük | Içerki gatnaw | Başga
  @Num() amount: number; @Column({ type: 'varchar', default: 'USD' }) currency: Currency; @Str(true) note: string;
}
@Entity() export class ForeignAllocation {
  @PrimaryGeneratedColumn() id: number;
  @Int() orderId: number; @Int() itemId: number; @Str() date: string; @Num() qty: number;
  @Int() workshopId: number; @Int(true) projectId: number; @Int(true) purchaseId: number; @Str(true) note: string;
}
@Entity() export class ForeignCashIn {
  @PrimaryGeneratedColumn() id: number;
  @Str() date: string; @Num() amount: number; @Column({ type: 'varchar', default: 'USD' }) currency: Currency;   // amount that reached the foreign kassa
  @Str(true) giver: string; @Str(true) note: string;
  @Column({ type: 'varchar', default: 'other' }) giverType: string;   // person | workshop | other
  @Int(true) giverUserId: number; @Int(true) giverWorkshopId: number; @Column({ type: 'varchar', default: 'Iş' }) giverAccount: string;
  @Num(true) paidAmount: number; @Str(true) paidCurrency: string; @Num(true) rate: number;   // what left the giver's kassa, and Manat per 1 USD when the currencies differ
  @Str(true) batch: string;
}
/** A daily step of a project stage: one planned day, ticked when done. */
@Entity() export class ProjectTask {
  @PrimaryGeneratedColumn() id: number;
  @Int() projectId: number; @Int() stageId: number; @Str() name: string; @Str() date: string; @Int() sort: number;
  @Bool(false) done: boolean; @Str(true) doneDate: string; @Str(true) note: string;
}
/** ---- Nahar (canteen): products, dishes with per-person ingredients, monthly menu, daily head counts, settings ---- */
@Entity() export class MealProduct {
  @PrimaryGeneratedColumn() id: number;
  @Str() name: string; @Column({ type: 'varchar', default: 'kg' }) unit: string;
  @Num(true) price: number;                                     // Manat per unit (for cost estimates and the shopping list)
  @Num(true) minQty: number;                                    // reorder level in the Nahar stock
  @Str(true) note: string;
}
@Entity() export class MealDish {
  @PrimaryGeneratedColumn() id: number;
  @Str() name: string; @Column({ type: 'varchar', default: 'Gurak' }) kind: string;   // Suwuk | Gurak
  @Column({ type: 'varchar', default: 'Towuk' }) protein: string;                     // Towuk | Et | Süňk | Gök önüm
  @Bool(true) active: boolean; @Str(true) note: string;
  @Column({ type: 'simple-json', nullable: true }) ingredients: { productId: number; qty: number }[];   // qty per 1 person, in the product's unit
}
@Entity() export class MealMenu {
  @PrimaryGeneratedColumn() id: number;
  @Str() date: string; @Str() slot: string;                     // Günortan | Agşam
  @Int(true) dishId: number; @Str(true) note: string;
}
/** head count of one workshop on one day (only days that differ from the standard are stored) */
@Entity() export class MealCount {
  @PrimaryGeneratedColumn() id: number;
  @Str() date: string; @Int() workshopId: number;
  @Num(true) lunch: number; @Num(true) dinner: number;          // empty = the standard count
  @Num(true) away: number;                                      // people working outside Ashgabat (montaž, gurluşyk): food money instead
  @Str(true) note: string;
}
@Entity() export class MealDay {
  @PrimaryGeneratedColumn() id: number;
  @Str() date: string; @Bool(false) closed: boolean; @Str(true) note: string;   // closed = no cooking that day
}
/** Nahar stock movements other than purchases: daily use (Sarp) and manual additions such as the opening balance (Giriş) */
@Entity() export class MealUse {
  @PrimaryGeneratedColumn() id: number;
  @Str() date: string; @Int() productId: number; @Num() qty: number;
  @Column({ type: 'varchar', default: 'Sarp' }) kind: string;   // Sarp (-) | Giriş (+)
  @Str(true) note: string;
}
@Entity() export class MealSetting {
  @PrimaryGeneratedColumn() id: number;
  @Column({ type: 'varchar', unique: true }) key: string; @Str(true) value: string;
}
export const ALL_ENTITIES = [PriceItem, LoginCode, MealProduct, MealDish, MealMenu, MealCount, MealDay, MealUse, MealSetting, EmployeeAdjust, ProjectTask, Expense, ForeignFactory, ForeignOrder, ForeignItem, ForeignPayment, ForeignAllocation, ForeignCashIn, ProjectStage, AppRole, Order, OrderItem, Receipt, ReceiptImage, Employee, Attendance, EmployeeAdvance, User, Workshop, Supplier, Client, Project, Item, Purchase, MoneyRequest, SupplierPayment, WorkshopPayment, ClientPayment, StockIssue, Asset];
