require("dotenv").config();
const express = require("express");
const cors = require("cors");
const app = express();
const port = process.env.PORT || 3000;
const admin = require("firebase-admin");
const decoded = Buffer.from(process.env.FB_SERVICE_KEY_BASE64, "base64").toString("utf8");
const serviceAccount = JSON.parse(decoded);
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");

app.use(cors());
app.use(express.json());

// MongoDB connection
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.xttfi9y.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

// Firebase admin init
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

// Middleware for Firebase token verification
const verifyFirebaseToken = async (req, res, next) => {
  const authHeaders = req.headers?.authorization;

  if (!authHeaders?.startsWith("Bearer ")) {
    return res.status(401).send({ message: "Unauthorized Access" });
  }

  const token = authHeaders.split(" ")[1];
  try {
    const decode = await admin.auth().verifyIdToken(token);
    req.decode = decode;
    next();
  } catch (error) {
    return res.status(401).send({ message: "Unauthorized Access" });
  }
};

// Middleware to check token email matches requested email
const verifyTokenEmail = async (req, res, next) => {
  if (req.params.email !== req.decode.email) {
    return res.status(403).send({ message: "Forbidden Access" });
  }
  next();
};

async function run() {
  try {
    const dataCollections = client.db("ekttorDB").collection("ekttor");
    const userCollections = client.db("ekttorDB").collection("user");
    const joinUserCollections = client.db("ekttorDB").collection("joinUser");

    // All Events - sorted by date ascending
    app.get("/event-Data", async (req, res) => {
      const cursor = dataCollections.find().sort({ date: 1 });
      const result = await cursor.toArray();
      res.send(result);
    });

    // Upcoming Events (date >= today, within 2 months)
   // Upcoming events route
app.get("/event-Data/upcoming", async (req, res) => {
  console.log("Fetching upcoming events...");
  const today = new Date();
  today.setHours(0, 0, 0, 0);  // আজকের দিন শুরু

  const twoMonthsLater = new Date(today);
  twoMonthsLater.setMonth(twoMonthsLater.getMonth() + 2);

  try {
    const cursor = dataCollections
      .find({
        date: {
          $gte: today,      // আজ থেকে বড় বা সমান
          $lte: twoMonthsLater,  // দুই মাসের মধ্যে
        },
      })
      .sort({ date: 1 });  // ascending date sort

    const result = await cursor.toArray();
    console.log("Upcoming events fetched:", result.length);
    res.send(result);
  } catch (error) {
    console.error("Error fetching upcoming events:", error);
    res.status(500).send({ message: "Error fetching upcoming events" });
  }
});

// Past events route
app.get("/event-Data/past", async (req, res) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);  // আজকের দিন শুরু

  try {
    const cursor = dataCollections
      .find({
        date: { $lt: today }  // আজকের থেকে ছোট ডেটা
      })
      .sort({ date: -1 }); // descending ডেটা (সবচেয়ে নতুন পাস্ট ইভেন্ট আগে)

    const result = await cursor.toArray();
    res.send(result);
  } catch (error) {
    console.error("Error fetching past events:", error);
    res.status(500).send({ message: "Error fetching past events" });
  }
});

    // Event by ID
    app.get("/event-Data/:id", async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await dataCollections.findOne(query);
      res.send(result);
    });

    // Events by user email (protected)
    app.get(
      "/users/:email",
      verifyFirebaseToken,
      verifyTokenEmail,
      async (req, res) => {
        const email = req.params.email;
        const query = { email };
        const result = await dataCollections.find(query).toArray();
        res.send(result);
      }
    );

    // Join user list (upcoming only, protected)
    app.get("/join-user", verifyFirebaseToken, async (req, res) => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const cursor = joinUserCollections
        .find({ date: { $gte: today } })
        .sort({ date: -1 });
      const result = await cursor.toArray();
      res.send(result);
    });

app.post("/event-Data", async (req, res) => {
  const eventData = req.body;

  // If date exists and is a string, convert it to Date object
  if (eventData.date && typeof eventData.date === "string") {
    eventData.date = new Date(eventData.date);
  }
  console.log(eventData, 'sfsdf');
  

  const result = await dataCollections.insertOne(eventData);
  res.send(result);
});


    // Add new user
    app.post("/users", async (req, res) => {
      const userData = req.body;
      const result = await userCollections.insertOne(userData);
      res.send(result);
    });

    // Join event (date converted to Date object)
    app.post("/join-user", async (req, res) => {
      const userData = req.body;
      userData.date = new Date(userData.date);
      const result = await joinUserCollections.insertOne(userData);
      res.send(result);
    });

    // Update event (date converted if present)
    app.put("/event-Data/:id", async (req, res) => {
      const id = req.params.id;
      const updatedData = req.body;
      if (updatedData.date) {
        updatedData.date = new Date(updatedData.date);
      }
      const query = { _id: new ObjectId(id) };
      const options = { upsert: true };
      const updateDoc = { $set: updatedData };
      const result = await dataCollections.updateOne(query, updateDoc, options);
      res.send(result);
    });

    // Delete event (protected)
    app.delete("/event-Data/:id", verifyFirebaseToken, async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await dataCollections.deleteOne(query);
      res.send(result);
    });
  } finally {
    // keep connection open for server life cycle
  }
}

run().catch(console.dir);

app.get("/", (req, res) => {
  res.send("Backend Server is running");
});

app.listen(port, () => {
  console.log(`Backend Server is running on ${port}`);
});
