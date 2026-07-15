/**
 * LuxSpace Real Estate - Express REST API Server
 * Handles: Auth (register/login), Properties (CRUD), Favorites (get/toggle)
 * Storage: db.json (file-based persistence, no external DB required)
 */

const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;
const DB_PATH = path.join(__dirname, 'db.json');

// ─── Middleware ────────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());

// Serve all frontend static files (HTML, CSS, JS) from the project root
app.use(express.static(__dirname));

// ─── DB Helpers ───────────────────────────────────────────────────────────────
function readDB() {
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
    return JSON.parse(raw);
}

function writeDB(data) {
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf-8');
}

// ─── AUTH ROUTES ──────────────────────────────────────────────────────────────

/**
 * POST /api/auth/register
 * Body: { name, email, password, role }
 * Returns: { message, user }
 */
app.post('/api/auth/register', async (req, res) => {
    const { name, email, password, role } = req.body;

    // Basic validation
    if (!name || !email || !password || !role) {
        return res.status(400).json({ error: 'All fields are required.' });
    }
    if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const db = readDB();
    const existing = db.users.find(u => u.email === email.toLowerCase());
    if (existing) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    // Hash password before storing
    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = {
        id: 'user_' + uuidv4(),
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password: hashedPassword,
        role,
        bio: `Hello! I am a proud LuxSpace ${role.toLowerCase()}.`
    };

    db.users.push(newUser);
    writeDB(db);

    // Return user without password
    const { password: _pw, ...safeUser } = newUser;
    res.status(201).json({ message: 'Registration successful.', user: safeUser });
});

/**
 * POST /api/auth/login
 * Body: { email, password }
 * Returns: { message, user }
 */
app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
    }

    const db = readDB();
    const user = db.users.find(u => u.email === email.trim().toLowerCase());
    if (!user) {
        return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const passwordMatch = await bcrypt.compare(password, user.password);
    if (!passwordMatch) {
        return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const { password: _pw, ...safeUser } = user;
    res.json({ message: `Welcome back, ${user.name}!`, user: safeUser });
});

/**
 * PUT /api/auth/profile/:userId
 * Body: { name, bio }
 * Returns: { message, user }
 */
app.put('/api/auth/profile/:userId', (req, res) => {
    const { userId } = req.params;
    const { name, bio } = req.body;

    if (!name || !name.trim()) {
        return res.status(400).json({ error: 'Name cannot be blank.' });
    }

    const db = readDB();
    const idx = db.users.findIndex(u => u.id === userId);
    if (idx === -1) {
        return res.status(404).json({ error: 'User not found.' });
    }

    db.users[idx].name = name.trim();
    db.users[idx].bio = bio || '';
    writeDB(db);

    const { password: _pw, ...safeUser } = db.users[idx];
    res.json({ message: 'Profile updated successfully.', user: safeUser });
});

// ─── PROPERTIES ROUTES ────────────────────────────────────────────────────────

/**
 * GET /api/properties
 * Query params: location, type, maxPrice, minBeds
 * Returns: array of property objects
 */
app.get('/api/properties', (req, res) => {
    const { location, type, maxPrice, minBeds } = req.query;

    const db = readDB();
    let props = db.properties;

    if (location) {
        props = props.filter(p =>
            p.location.toLowerCase().includes(location.toLowerCase())
        );
    }
    if (type) {
        props = props.filter(p => p.type === type);
    }
    if (maxPrice) {
        props = props.filter(p => p.price <= parseInt(maxPrice));
    }
    if (minBeds) {
        props = props.filter(p => p.beds >= parseInt(minBeds));
    }

    res.json(props);
});

/**
 * GET /api/properties/:propertyId
 * Returns: property object or 404
 */
app.get('/api/properties/:propertyId', (req, res) => {
    const { propertyId } = req.params;
    const db = readDB();
    const prop = db.properties.find(p => p.id === propertyId);
    
    if (!prop) {
        return res.status(404).json({ error: 'Property not found.' });
    }
    
    res.json(prop);
});

/**
 * POST /api/properties
 * Body: { title, price, location, type, beds, baths, area, image, description, ownerId }
 * Returns: { message, property }
 */
app.post('/api/properties', (req, res) => {
    const { title, price, location, type, beds, baths, area, image, description, ownerId } = req.body;

    if (!title || !price || !location || !type || !beds || !baths || !area || !image || !description || !ownerId) {
        return res.status(400).json({ error: 'All property fields are required.' });
    }

    const newProperty = {
        id: 'prop_' + uuidv4(),
        title: title.trim(),
        price: parseFloat(price),
        location: location.trim(),
        type,
        beds: parseInt(beds),
        baths: parseInt(baths),
        area: parseInt(area),
        image,
        description: description.trim(),
        ownerId
    };

    const db = readDB();
    db.properties.unshift(newProperty); // add to top of list
    writeDB(db);

    res.status(201).json({ message: 'Property published successfully.', property: newProperty });
});

/**
 * DELETE /api/properties/:propertyId
 * Query: ?ownerId=xxx  (ownership check)
 * Returns: { message }
 */
app.delete('/api/properties/:propertyId', (req, res) => {
    const { propertyId } = req.params;
    const { ownerId } = req.query;

    const db = readDB();
    const prop = db.properties.find(p => p.id === propertyId);

    if (!prop) {
        return res.status(404).json({ error: 'Property not found.' });
    }
    if (prop.ownerId !== ownerId) {
        return res.status(403).json({ error: 'Not authorized to delete this property.' });
    }

    db.properties = db.properties.filter(p => p.id !== propertyId);
    writeDB(db);

    res.json({ message: 'Property removed successfully.' });
});

// ─── FAVORITES ROUTES ─────────────────────────────────────────────────────────

/**
 * GET /api/favorites/:userId
 * Returns: { favoriteIds: string[] }
 */
app.get('/api/favorites/:userId', (req, res) => {
    const { userId } = req.params;
    const db = readDB();
    const favIds = db.favorites[userId] || [];
    res.json({ favoriteIds: favIds });
});

/**
 * POST /api/favorites/:userId/toggle
 * Body: { propertyId }
 * Returns: { added: boolean, favoriteIds: string[] }
 */
app.post('/api/favorites/:userId/toggle', (req, res) => {
    const { userId } = req.params;
    const { propertyId } = req.body;

    if (!propertyId) {
        return res.status(400).json({ error: 'propertyId is required.' });
    }

    const db = readDB();
    if (!db.favorites[userId]) {
        db.favorites[userId] = [];
    }

    const idx = db.favorites[userId].indexOf(propertyId);
    let added = false;

    if (idx === -1) {
        db.favorites[userId].push(propertyId);
        added = true;
    } else {
        db.favorites[userId].splice(idx, 1);
    }

    writeDB(db);
    res.json({ added, favoriteIds: db.favorites[userId] });
});

// ─── Catch-all: serve index.html for any unmatched routes ─────────────────────
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// ─── Start Server ─────────────────────────────────────────────────────────────
app.listen(PORT, () => {
    console.log(`\n  LuxSpace API running at http://localhost:${PORT}`);
    console.log(`  Frontend:  http://localhost:${PORT}/index.html`);
    console.log(`  API Base:  http://localhost:${PORT}/api\n`);
});
