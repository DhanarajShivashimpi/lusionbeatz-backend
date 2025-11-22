import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { sendOTP } from "./email";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomInt } from "crypto";

// JWT secret (should be in env vars in production)
const JWT_SECRET = process.env.JWT_SECRET || "lusionbeatz-secret-key-change-in-production";

// Middleware to verify JWT and attach user to request
interface AuthRequest extends Request {
  user?: any;
}

async function authenticateToken(req: AuthRequest, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.split(" ")[1] || req.headers.cookie?.split("token=")[1]?.split(";")[0];

  if (!token) {
    return res.status(401).json({ message: "Authentication required" });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    const user = await storage.getUser(decoded.userId);
    if (!user) {
      return res.status(401).json({ message: "User not found" });
    }
    req.user = user;
    next();
  } catch (error) {
    return res.status(403).json({ message: "Invalid token" });
  }
}

async function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }
  next();
}


export async function registerRoutes(app: Express): Promise<Server> {
  // ============ AUTH ROUTES ============
  
  // Signup
  app.post("/api/auth/signup", async (req: Request, res: Response) => {
    try {
      const { name, email, password } = req.body;

      if (!name || !email || !password) {
        return res.status(400).json({ message: "All fields are required" });
      }

      const existingUser = await storage.getUserByEmail(email);
      if (existingUser) {
        return res.status(400).json({ message: "Email already registered" });
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      const otp = randomInt(100000, 999999).toString();
      const otpExpiry = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

      const user = await storage.createUser({
        name,
        email,
        password: hashedPassword,
        otpCode: otp,
        otpExpiry,
      });

      // Send OTP via Gmail
      const emailResult = await sendOTP(email, otp);
      if (!emailResult.success) {
        console.warn(`⚠️  Email sending failed: ${emailResult.message}`);
      }

      res.json({ 
        message: "Signup successful. Check your email for OTP."
      });
    } catch (error: any) {
      console.error("Signup error:", error);
      res.status(500).json({ message: "Server error" });
    }
  });

  // Verify OTP
  app.post("/api/auth/verify-otp", async (req: Request, res: Response) => {
    try {
      const { email, otp } = req.body;

      if (!email || !otp) {
        return res.status(400).json({ message: "Email and OTP are required" });
      }

      const user = await storage.getUserByEmail(email);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      if (user.verified) {
        return res.status(400).json({ message: "Email already verified" });
      }

      if (user.otpCode !== otp) {
        return res.status(400).json({ message: "Invalid OTP" });
      }

      if (user.otpExpiry && new Date() > new Date(user.otpExpiry)) {
        return res.status(400).json({ message: "OTP expired" });
      }

      await storage.updateUser(user.id, {
        verified: true,
        otpCode: null,
        otpExpiry: null,
      });

      res.json({ message: "Email verified successfully" });
    } catch (error: any) {
      console.error("Verify OTP error:", error);
      res.status(500).json({ message: "Server error" });
    }
  });

  // Resend OTP
  app.post("/api/auth/resend-otp", async (req: Request, res: Response) => {
    try {
      const { email } = req.body;

      if (!email) {
        return res.status(400).json({ message: "Email is required" });
      }

      const user = await storage.getUserByEmail(email);
      if (!user) {
        return res.status(404).json({ message: "User not found. Please sign up first." });
      }

      if (user.verified) {
        return res.status(400).json({ message: "Email already verified. Please log in." });
      }

      // Generate new OTP
      const otp = randomInt(100000, 999999).toString();
      const otpExpiry = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

      await storage.updateUser(user.id, {
        otpCode: otp,
        otpExpiry,
      });

      // Send OTP via Gmail
      const emailResult = await sendOTP(email, otp);
      if (!emailResult.success) {
        console.warn(`⚠️  Email sending failed: ${emailResult.message}`);
      }

      res.json({ message: "OTP sent to your email. Check your inbox." });
    } catch (error: any) {
      console.error("Resend OTP error:", error);
      res.status(500).json({ message: "Server error" });
    }
  });

  // Login
  app.post("/api/auth/login", async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body;

      if (!email || !password) {
        return res.status(400).json({ message: "Email and password are required" });
      }

      const user = await storage.getUserByEmail(email);
      if (!user) {
        return res.status(401).json({ message: "Invalid credentials" });
      }

      if (!user.verified) {
        return res.status(403).json({ message: "Please verify your email first" });
      }

      const validPassword = await bcrypt.compare(password, user.password);
      if (!validPassword) {
        return res.status(401).json({ message: "Invalid credentials" });
      }

      const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: "7d" });

      res.cookie("token", token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      });

      res.json({ message: "Login successful", token });
    } catch (error: any) {
      console.error("Login error:", error);
      res.status(500).json({ message: "Server error" });
    }
  });

  // Get current user
  app.get("/api/auth/me", authenticateToken, async (req: AuthRequest, res: Response) => {
    const { password, otpCode, ...userWithoutSensitive } = req.user;
    res.json(userWithoutSensitive);
  });

  // Logout
  app.post("/api/auth/logout", (_req: Request, res: Response) => {
    res.clearCookie("token");
    res.json({ message: "Logged out successfully" });
  });

  // ============ USER ROUTES ============

  // Update profile
  app.patch("/api/users/profile", authenticateToken, async (req: AuthRequest, res: Response) => {
    try {
      const { name } = req.body;
      const updatedUser = await storage.updateUser(req.user.id, { name });
      res.json(updatedUser);
    } catch (error: any) {
      res.status(500).json({ message: "Server error" });
    }
  });

  // Update bank details
  app.patch("/api/users/bank-details", authenticateToken, async (req: AuthRequest, res: Response) => {
    try {
      const bankDetails = req.body;
      const updatedUser = await storage.updateUser(req.user.id, { bankDetails });
      res.json(updatedUser);
    } catch (error: any) {
      res.status(500).json({ message: "Server error" });
    }
  });

  // ============ SAMPLE ROUTES ============

  // Get samples by type (public)
  app.get("/api/samples", async (req: Request, res: Response) => {
    try {
      const { type, status } = req.query;
      if (type) {
        const samples = await storage.getSamplesByType(type as string, status as string);
        res.json(samples);
      } else {
        const samples = await storage.getAllSamples();
        res.json(samples);
      }
    } catch (error: any) {
      res.status(500).json({ message: "Server error" });
    }
  });

  // Get user's uploads
  app.get("/api/samples/my-uploads", authenticateToken, async (req: AuthRequest, res: Response) => {
    try {
      const samples = await storage.getSamplesByUser(req.user.id);
      res.json(samples);
    } catch (error: any) {
      res.status(500).json({ message: "Server error" });
    }
  });

  // Upload sample
  app.post("/api/samples/upload", authenticateToken, async (req: AuthRequest, res: Response) => {
    try {
      // Enforce creator approval
      if (!req.user.approvedCreator) {
        return res.status(403).json({ 
          message: "You must be approved as a creator to upload samples. Please contact admin." 
        });
      }

      const sampleData = req.body;
      
      const sample = await storage.createSample({
        ...sampleData,
        uploadedBy: req.user.id,
        status: "pending",
      });

      res.json({ message: "Sample uploaded successfully", sample });
    } catch (error: any) {
      console.error("Upload error:", error);
      res.status(500).json({ message: "Server error" });
    }
  });

  // ============ CART ROUTES ============

  // Get cart
  app.get("/api/cart", authenticateToken, async (req: AuthRequest, res: Response) => {
    try {
      const cartItems = await storage.getCart(req.user.id);
      
      const items = await Promise.all(
        cartItems.map(async (cartItem) => {
          const sample = await storage.getSample(cartItem.sampleId);
          return sample;
        })
      );

      const validItems = items.filter(Boolean);
      const total = validItems.reduce((sum, item) => sum + parseFloat(item!.price), 0);

      res.json({ items: validItems, total });
    } catch (error: any) {
      res.status(500).json({ message: "Server error" });
    }
  });

  // Add to cart
  app.post("/api/cart/add", authenticateToken, async (req: AuthRequest, res: Response) => {
    try {
      const { sampleId } = req.body;
      
      const sample = await storage.getSample(sampleId);
      if (!sample) {
        return res.status(404).json({ message: "Sample not found" });
      }

      await storage.addToCart(req.user.id, sampleId);
      res.json({ message: "Added to cart" });
    } catch (error: any) {
      res.status(500).json({ message: "Server error" });
    }
  });

  // Remove from cart
  app.post("/api/cart/remove", authenticateToken, async (req: AuthRequest, res: Response) => {
    try {
      const { sampleId } = req.body;
      await storage.removeFromCart(req.user.id, sampleId);
      res.json({ message: "Removed from cart" });
    } catch (error: any) {
      res.status(500).json({ message: "Server error" });
    }
  });

  // ============ ORDER ROUTES ============

  // Create order
  app.post("/api/orders/create", authenticateToken, async (req: AuthRequest, res: Response) => {
    try {
      const { utr } = req.body;
      
      if (!utr || utr.length < 6) {
        return res.status(400).json({ message: "Invalid UTR number" });
      }

      const cartItems = await storage.getCart(req.user.id);

      if (cartItems.length === 0) {
        return res.status(400).json({ message: "Cart is empty" });
      }

      const samples = await Promise.all(
        cartItems.map(item => storage.getSample(item.sampleId))
      );

      const validSamples = samples.filter(Boolean);
      const total = validSamples.reduce((sum, s) => sum + parseFloat(s!.price), 0);
      const creatorEarning = total * 0.7;
      const platformEarning = total * 0.3;

      const order = await storage.createOrder({
        buyerId: req.user.id,
        samples: validSamples.map(s => ({ id: s!.id, title: s!.title, price: s!.price })),
        amount: total.toString(),
        utr,
        status: "paid",
        creatorEarning: creatorEarning.toString(),
        platformEarning: platformEarning.toString(),
      });

      // Clear cart
      await storage.clearCart(req.user.id);

      res.json({ message: "Order created successfully", order });
    } catch (error: any) {
      console.error("Create order error:", error);
      res.status(500).json({ message: "Server error" });
    }
  });

  // Get user's purchases
  app.get("/api/orders/my-purchases", authenticateToken, async (req: AuthRequest, res: Response) => {
    try {
      const orders = await storage.getOrdersByBuyer(req.user.id);
      res.json(orders);
    } catch (error: any) {
      res.status(500).json({ message: "Server error" });
    }
  });

  // ============ ADMIN ROUTES ============

  // Get all users
  app.get("/api/admin/users", authenticateToken, requireAdmin, async (_req: Request, res: Response) => {
    try {
      const users = await storage.getAllUsers();
      res.json(users);
    } catch (error: any) {
      res.status(500).json({ message: "Server error" });
    }
  });

  // Get all samples
  app.get("/api/admin/samples", authenticateToken, requireAdmin, async (_req: Request, res: Response) => {
    try {
      const samples = await storage.getAllSamples();
      res.json(samples);
    } catch (error: any) {
      res.status(500).json({ message: "Server error" });
    }
  });

  // Get all orders
  app.get("/api/admin/orders", authenticateToken, requireAdmin, async (_req: Request, res: Response) => {
    try {
      const orders = await storage.getAllOrders();
      res.json(orders);
    } catch (error: any) {
      res.status(500).json({ message: "Server error" });
    }
  });

  // Approve user as creator
  app.post("/api/admin/approve-user", authenticateToken, requireAdmin, async (req: Request, res: Response) => {
    try {
      const { userId } = req.body;
      const user = await storage.updateUser(userId, { approvedCreator: true });
      res.json({ message: "User approved", user });
    } catch (error: any) {
      res.status(500).json({ message: "Server error" });
    }
  });

  // Approve sample
  app.post("/api/admin/approve-sample", authenticateToken, requireAdmin, async (req: Request, res: Response) => {
    try {
      const { sampleId } = req.body;
      const sample = await storage.updateSample(sampleId, { status: "approved" });
      res.json({ message: "Sample approved", sample });
    } catch (error: any) {
      res.status(500).json({ message: "Server error" });
    }
  });

  // Reject sample
  app.post("/api/admin/reject-sample", authenticateToken, requireAdmin, async (req: Request, res: Response) => {
    try {
      const { sampleId } = req.body;
      const sample = await storage.updateSample(sampleId, { status: "rejected" });
      res.json({ message: "Sample rejected", sample });
    } catch (error: any) {
      res.status(500).json({ message: "Server error" });
    }
  });

  // Delete user
  app.delete("/api/admin/users/:userId", authenticateToken, requireAdmin, async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      await storage.deleteUser(userId);
      res.json({ message: "User deleted" });
    } catch (error: any) {
      res.status(500).json({ message: "Server error" });
    }
  });

  // Delete sample
  app.delete("/api/admin/samples/:sampleId", authenticateToken, requireAdmin, async (req: Request, res: Response) => {
    try {
      const { sampleId } = req.params;
      await storage.deleteSample(sampleId);
      res.json({ message: "Sample deleted" });
    } catch (error: any) {
      res.status(500).json({ message: "Server error" });
    }
  });

  const httpServer = createServer(app);

  return httpServer;
}
