import express from "express";
import cors from "cors";
import bodyParser from "body-parser";
import { v4 as uuidv4 } from "uuid";
import { MongoClient, ObjectId } from "mongodb";

const app = express();
const PORT = process.env.PORT || 3001;
const MONGO_URL = process.env.MONGO_URL || "mongodb://localhost:27017";
const DB_NAME = process.env.DB_NAME || "cms";

app.use(cors());
app.use(bodyParser.json());

let db, users, slots, cars;

MongoClient.connect(MONGO_URL)
  .then((client) => {
    db = client.db(DB_NAME);
    users = db.collection("users");
    slots = db.collection("slots");
    cars = db.collection("cars");
    app.listen(PORT, () => {
      console.log(`Backend server running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Failed to connect to MongoDB", err);
    process.exit(1);
  });

// User registration
app.post("/api/register", async (req, res) => {
  const { email, password, name, role = "attendant" } = req.body;
  const existing = await users.findOne({ email });
  if (existing) {
    return res.status(400).json({ error: "Email already registered" });
  }
  const user = {
    id: uuidv4(),
    email,
    name,
    role,
    createdAt: new Date().toISOString(),
    password, // In production, hash this!
  };
  await users.insertOne(user);
  res.json({ success: true, user });
});

// User login
app.post("/api/login", async (req, res) => {
  const { email, password } = req.body;
  const user = await users.findOne({ email, password });
  if (!user) {
    return res.status(401).json({ error: "Invalid credentials" });
  }
  res.json({ success: true, user });
});

// Get all slots
app.get("/api/slots", async (req, res) => {
  const allSlots = await slots.find().toArray();
  res.json(allSlots);
});

// Initialize slots (if empty)
app.post("/api/slots/init", async (req, res) => {
  const count = await slots.countDocuments();
  if (count > 0) return res.json({ success: true });
  let newSlots = [];
  for (let floor = 1; floor <= 3; floor++) {
    for (let slotNum = 1; slotNum <= 10; slotNum++) {
      newSlots.push({
        id: uuidv4(),
        slotNumber: `${floor}${slotNum.toString().padStart(2, "0")}`,
        floor,
        isOccupied: false,
      });
    }
  }
  await slots.insertMany(newSlots);
  res.json({ success: true });
});

// Get all cars
app.get("/api/cars", async (req, res) => {
  const allCars = await cars.find().toArray();
  res.json(allCars);
});

// Add a car (park)
app.post("/api/cars", async (req, res) => {
  const { licensePlate, ownerName, ownerPhone, slotId } = req.body;
  const slot = await slots.findOne({ id: slotId, isOccupied: false });
  if (!slot) return res.status(400).json({ error: "Slot not available" });
  const car = {
    id: uuidv4(),
    licensePlate,
    ownerName,
    ownerPhone,
    slotId,
    entryTime: new Date().toISOString(),
    status: "parked",
  };
  await cars.insertOne(car);
  await slots.updateOne({ id: slotId }, { $set: { isOccupied: true } });
  res.json({ success: true, car });
});

// Car exit
app.post("/api/cars/exit", async (req, res) => {
  const { carId } = req.body;
  const car = await cars.findOne({ id: carId, status: "parked" });
  if (!car) return res.status(404).json({ error: "Car not found or already exited" });
  await cars.updateOne({ id: carId }, { $set: { status: "exited", exitTime: new Date().toISOString() } });
  await slots.updateOne({ id: car.slotId }, { $set: { isOccupied: false } });
  res.json({ success: true });
});


// Parking stats
app.get("/api/stats", async (req, res) => {
  const total = await slots.countDocuments();
  const occupied = await slots.countDocuments({ isOccupied: true });
  const available = total - occupied;
  const occupancyRate = total > 0 ? Math.round((occupied / total) * 100) : 0;
  res.json({ total, occupied, available, occupancyRate });
});

app.listen(PORT, () => {
  console.log(`Backend server running on port ${PORT}`);
});
