const express = require('express');
const path = require('path');
const app = express();

const products = [
  { id: 1, name: 'Laptop', price: 50000 },
  { id: 2, name: 'Phone', price: 20000 },
  { id: 3, name: 'Headphones', price: 3000 }
];

// API endpoint — frontend isse call karega
app.get('/api/products', (req, res) => {
  res.json(products);
});

// Health check — Kubernetes/Jenkins isse check karenge
app.get('/health', (req, res) => {
  res.status(200).send('OK');
});

// Frontend serve karo
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`App running on port ${PORT}`);
});