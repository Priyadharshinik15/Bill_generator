// server.js
const express = require("express");
const mysql = require("mysql2");
const bodyParser = require("body-parser");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const PDFDocument = require("pdfkit");

const app = express();
const PORT = 5000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, "public"))); // serve frontend

// MySQL connection
const db = mysql.createConnection({
  host: "localhost",
  user: "root",
  password: "Priya@1", // your password
  database: "restaurant_db"
});

db.connect(err => {
  if (err) throw err;
  console.log("✅ MySQL Connected...");
});

// Get menu items
app.get("/menu", (req, res) => {
  db.query("SELECT * FROM menu", (err, results) => {
    if (err) return res.status(500).json({ error: err });
    res.json(results);
  });
});

// Add or update cart
app.post("/cart", (req, res) => {
  const { item_id, quantity } = req.body;
  if (!item_id || !quantity) return res.status(400).json({ message: "item_id and quantity required" });

  const checkSql = "SELECT * FROM cart WHERE item_id = ?";
  db.query(checkSql, [item_id], (err, result) => {
    if (err) return res.status(500).json({ message: "Database error" });

    if (result.length > 0) {
      // Increment quantity if exists
      const updateSql = "UPDATE cart SET quantity = quantity + ? WHERE item_id = ?";
      db.query(updateSql, [quantity, item_id], err2 => {
        if (err2) return res.status(500).json({ message: "Database error" });
        res.json({ message: "Item quantity updated in cart" });
      });
    } else {
      const insertSql = "INSERT INTO cart (item_id, quantity) VALUES (?, ?)";
      db.query(insertSql, [item_id, quantity], err3 => {
        if (err3) return res.status(500).json({ message: "Database error" });
        res.json({ message: "Item added to cart" });
      });
    }
  });
});

// Get cart items
app.get("/cart", (req, res) => {
  const sql = `
    SELECT c.id, m.name, m.price, c.quantity, (m.price*c.quantity) AS total
    FROM cart c JOIN menu m ON c.item_id = m.id
  `;
  db.query(sql, (err, results) => {
    if (err) return res.status(500).json({ message: err });
    res.json(results);
  });
});

// Remove single cart item
app.delete("/cart/:id", (req, res) => {
  const cartId = req.params.id;
  db.query("DELETE FROM cart WHERE id = ?", [cartId], (err) => {
    if (err) return res.status(500).json({ message: err });
    res.json({ message: "Item removed from cart" });
  });
});

// Clear entire cart
app.delete("/cart", (req, res) => {
  db.query("DELETE FROM cart", (err) => {
    if (err) return res.status(500).json({ message: err });
    res.json({ message: "Cart cleared" });
  });
});

// Checkout and generate PDF invoice
app.post("/checkout", (req, res) => {
  const sql = `
    SELECT m.name, m.price, c.quantity, (m.price*c.quantity) AS total
    FROM cart c JOIN menu m ON c.item_id = m.id
  `;
  db.query(sql, (err, items) => {
    if (err) return res.status(500).json({ message: err });
    if (items.length === 0) return res.status(400).json({ message: "Cart empty" });

    let grandTotal = 0;
    items.forEach(i => grandTotal += parseFloat(i.total));

    const doc = new PDFDocument({ margin: 40 });
    const fileName = `invoice_${Date.now()}.pdf`;
    const filePath = path.join(__dirname, fileName);
    const writeStream = fs.createWriteStream(filePath);
    doc.pipe(writeStream);

    doc.fontSize(22).text("🍽 Our Restaurant - Invoice", { align: "center" });
    doc.fontSize(12).text(`Date: ${new Date().toLocaleString()}`, { align: "right" }).moveDown();

    // Table
    doc.fontSize(12);
    const tableTop = 160;
    doc.text("Item", 50, tableTop);
    doc.text("Price", 300, tableTop, { width: 90, align: "right" });
    doc.text("Qty", 390, tableTop, { width: 90, align: "right" });
    doc.text("Total", 480, tableTop, { width: 90, align: "right" });
    doc.moveTo(50, tableTop + 18).lineTo(550, tableTop + 18).stroke();

    let y = tableTop + 30;
    items.forEach(item => {
      const price = parseFloat(item.price);
      const total = parseFloat(item.total);
      doc.text(item.name, 50, y);
      doc.text(`$${price.toFixed(2)}`, 300, y, { width: 90, align: "right" });
      doc.text(item.quantity, 390, y, { width: 90, align: "right" });
      doc.text(`$${total.toFixed(2)}`, 480, y, { width: 90, align: "right" });
      y += 20;
    });

    doc.moveDown(2);
    doc.fontSize(16).text(`Grand Total: $${grandTotal.toFixed(2)}`, { align: "right" });
    doc.moveDown(2);
    doc.fontSize(12).text("🙏 Thank you for dining with us!", { align: "center" });
    doc.end();

    writeStream.on("finish", () => {
      db.query("DELETE FROM cart", (errDel) => {
        res.download(filePath, "invoice.pdf", () => fs.unlinkSync(filePath));
      });
    });
  });
});

app.listen(PORT, () => console.log(`🚀 Server running on http://localhost:${PORT}`));
