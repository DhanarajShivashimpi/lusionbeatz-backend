import { users, samples, orders, cart, type User, type InsertUser, type Sample, type InsertSample, type Order, type InsertOrder, type Cart, type InsertCart } from "@shared/schema";
import { db } from "./db";
import { eq, and, desc } from "drizzle-orm";

export interface IStorage {
  // Users
  getUser(id: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: string, updates: Partial<User>): Promise<User | undefined>;
  getAllUsers(): Promise<User[]>;
  deleteUser(id: string): Promise<void>;

  // Samples
  createSample(sample: InsertSample & { uploadedBy: string }): Promise<Sample>;
  getSample(id: string): Promise<Sample | undefined>;
  getSamplesByType(type: string, status?: string): Promise<Sample[]>;
  getSamplesByUser(userId: string): Promise<Sample[]>;
  getAllSamples(): Promise<Sample[]>;
  updateSample(id: string, updates: Partial<Sample>): Promise<Sample | undefined>;
  deleteSample(id: string): Promise<void>;

  // Orders
  createOrder(order: InsertOrder): Promise<Order>;
  getOrdersByBuyer(buyerId: string): Promise<Order[]>;
  getAllOrders(): Promise<Order[]>;

  // Cart
  addToCart(userId: string, sampleId: string): Promise<Cart>;
  removeFromCart(userId: string, sampleId: string): Promise<void>;
  getCart(userId: string): Promise<Cart[]>;
  clearCart(userId: string): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  // Users
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user || undefined;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user || undefined;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }

  async updateUser(id: string, updates: Partial<User>): Promise<User | undefined> {
    const [user] = await db.update(users).set(updates).where(eq(users.id, id)).returning();
    return user || undefined;
  }

  async getAllUsers(): Promise<User[]> {
    return await db.select().from(users).orderBy(desc(users.createdAt));
  }

  async deleteUser(id: string): Promise<void> {
    await db.delete(users).where(eq(users.id, id));
  }

  // Samples
  async createSample(sample: InsertSample & { uploadedBy: string }): Promise<Sample> {
    const [newSample] = await db.insert(samples).values(sample).returning();
    return newSample;
  }

  async getSample(id: string): Promise<Sample | undefined> {
    const [sample] = await db.select().from(samples).where(eq(samples.id, id));
    return sample || undefined;
  }

  async getSamplesByType(type: string, status?: string): Promise<Sample[]> {
    if (status) {
      return await db.select().from(samples)
        .where(and(eq(samples.type, type), eq(samples.status, status)))
        .orderBy(desc(samples.createdAt));
    }
    return await db.select().from(samples)
      .where(eq(samples.type, type))
      .orderBy(desc(samples.createdAt));
  }

  async getSamplesByUser(userId: string): Promise<Sample[]> {
    return await db.select().from(samples)
      .where(eq(samples.uploadedBy, userId))
      .orderBy(desc(samples.createdAt));
  }

  async getAllSamples(): Promise<Sample[]> {
    return await db.select().from(samples).orderBy(desc(samples.createdAt));
  }

  async updateSample(id: string, updates: Partial<Sample>): Promise<Sample | undefined> {
    const [sample] = await db.update(samples).set(updates).where(eq(samples.id, id)).returning();
    return sample || undefined;
  }

  async deleteSample(id: string): Promise<void> {
    await db.delete(samples).where(eq(samples.id, id));
  }

  // Orders
  async createOrder(order: InsertOrder): Promise<Order> {
    const [newOrder] = await db.insert(orders).values(order).returning();
    return newOrder;
  }

  async getOrdersByBuyer(buyerId: string): Promise<Order[]> {
    return await db.select().from(orders)
      .where(eq(orders.buyerId, buyerId))
      .orderBy(desc(orders.createdAt));
  }

  async getAllOrders(): Promise<Order[]> {
    return await db.select().from(orders).orderBy(desc(orders.createdAt));
  }

  // Cart
  async addToCart(userId: string, sampleId: string): Promise<Cart> {
    const existing = await db.select().from(cart)
      .where(and(eq(cart.userId, userId), eq(cart.sampleId, sampleId)));
    
    if (existing.length > 0) {
      return existing[0];
    }

    const [cartItem] = await db.insert(cart).values({ userId, sampleId }).returning();
    return cartItem;
  }

  async removeFromCart(userId: string, sampleId: string): Promise<void> {
    await db.delete(cart).where(and(eq(cart.userId, userId), eq(cart.sampleId, sampleId)));
  }

  async getCart(userId: string): Promise<Cart[]> {
    return await db.select().from(cart).where(eq(cart.userId, userId));
  }

  async clearCart(userId: string): Promise<void> {
    await db.delete(cart).where(eq(cart.userId, userId));
  }
}

export const storage = new DatabaseStorage();
