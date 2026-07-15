import { neon } from '@neondatabase/serverless';
import * as fs from 'fs';
import * as path from 'path';

const MOCK_PG_FILE_PATH = path.join(process.cwd(), 'mock_pg_db.json');

function readPgMockDb() {
  if (!fs.existsSync(MOCK_PG_FILE_PATH)) {
    const initial = { users: [], products: [], orders: [], wishlist: [] };
    fs.writeFileSync(MOCK_PG_FILE_PATH, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const data = fs.readFileSync(MOCK_PG_FILE_PATH, 'utf-8');
    return JSON.parse(data);
  } catch (err) {
    console.error('Error reading mock pg db:', err);
    return { users: [], products: [], orders: [], wishlist: [] };
  }
}

function writePgMockDb(data: any) {
  try {
    fs.writeFileSync(MOCK_PG_FILE_PATH, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error writing mock pg db:', err);
  }
}

function mockSql(strings: TemplateStringsArray, ...values: any[]): any {
  const db = readPgMockDb();
  const queryText = strings.join('__VAL__').trim();
  const normalizedQuery = queryText.replace(/\s+/g, ' ');

  // 1. CREATE TABLE
  if (normalizedQuery.includes('CREATE TABLE')) {
    return [];
  }

  // 2. DELETE FROM products WHERE id = ...
  if (normalizedQuery.includes('DELETE FROM products WHERE id =')) {
    const id = parseInt(values[0]);
    db.products = db.products.filter((p: any) => p.id !== id);
    writePgMockDb(db);
    return [];
  }

  // 3. DELETE FROM products
  if (normalizedQuery.includes('DELETE FROM products')) {
    db.products = [];
    writePgMockDb(db);
    return [];
  }

  // 4. INSERT INTO products
  if (normalizedQuery.startsWith('INSERT INTO products')) {
    let newProduct: any = {};
    if (values.length === 11) {
      const [name, description, price, original_price, category, fabric, color, image_url, images, in_stock, featured] = values;
      newProduct = {
        id: db.products.length ? Math.max(...db.products.map((p: any) => p.id)) + 1 : 1,
        name,
        description,
        price: parseFloat(price),
        original_price: original_price ? parseFloat(original_price) : null,
        category,
        fabric,
        color,
        image_url,
        images,
        in_stock: in_stock !== undefined ? in_stock : true,
        featured: featured || false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
    } else {
      const [name, description, price, original_price, category, fabric, color, image_url, images, featured] = values;
      newProduct = {
        id: db.products.length ? Math.max(...db.products.map((p: any) => p.id)) + 1 : 1,
        name,
        description,
        price: parseFloat(price),
        original_price: original_price ? parseFloat(original_price) : null,
        category,
        fabric,
        color,
        image_url,
        images,
        in_stock: true,
        featured: featured || false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
    }
    db.products.push(newProduct);
    writePgMockDb(db);
    return [newProduct];
  }

  // 5. UPDATE products
  if (normalizedQuery.startsWith('UPDATE products SET')) {
    const id = parseInt(values[values.length - 1]);
    const [name, description, price, original_price, category, fabric, color, image_url, images, in_stock, featured] = values;
    const index = db.products.findIndex((p: any) => p.id === id);
    if (index !== -1) {
      const updated = {
        ...db.products[index],
        name,
        description,
        price: parseFloat(price),
        original_price: original_price ? parseFloat(original_price) : null,
        category,
        fabric,
        color,
        image_url,
        images,
        in_stock: in_stock !== undefined ? in_stock : true,
        featured: featured || false,
        updated_at: new Date().toISOString()
      };
      db.products[index] = updated;
      writePgMockDb(db);
      return [updated];
    }
    return [];
  }

  // 6. SELECT COUNT(*)::integer as count FROM products
  if (normalizedQuery.includes('COUNT(*)::integer as count FROM products')) {
    return [{ count: db.products.length }];
  }

  // 7. SELECT COUNT(*)::integer as count FROM orders
  if (normalizedQuery.includes('COUNT(*)::integer as count FROM orders')) {
    return [{ count: db.orders.length }];
  }

  // 8. SELECT COUNT(*)::integer as count FROM users
  if (normalizedQuery.includes('COUNT(*)::integer as count FROM users')) {
    return [{ count: db.users.length }];
  }

  // 9. SELECT SUM(total)::numeric as sum FROM orders
  if (normalizedQuery.includes('SUM(total)::numeric as sum FROM orders') || normalizedQuery.includes('SUM(total)::numeric as sum')) {
    const activeOrders = db.orders.filter((o: any) => o.status !== 'cancelled');
    const totalRevenue = activeOrders.reduce((sum: number, o: any) => sum + parseFloat(o.total || 0), 0);
    return [{ sum: String(totalRevenue) }];
  }

  // 10. SELECT * FROM products WHERE id = ${id}
  if (normalizedQuery.includes('SELECT * FROM products WHERE id =')) {
    const id = parseInt(values[0]);
    const found = db.products.filter((p: any) => p.id === id);
    return found;
  }

  // 11. SELECT * FROM products WHERE category = ... AND in_stock = true
  if (normalizedQuery.includes('WHERE category = __VAL__ AND in_stock = true')) {
    const category = values[0];
    let res = db.products.filter((p: any) => p.category === category && p.in_stock === true);
    res.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return res;
  }

  // 12. SELECT * FROM products WHERE featured = true AND in_stock = true
  if (normalizedQuery.includes('WHERE featured = true AND in_stock = true')) {
    let res = db.products.filter((p: any) => p.featured === true && p.in_stock === true);
    res.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return res;
  }

  // 13. SELECT * FROM products WHERE (name ILIKE ... OR description ILIKE ...) AND in_stock = true
  if (normalizedQuery.includes('name ILIKE') && normalizedQuery.includes('in_stock = true')) {
    const rawSearch = values[0] || '';
    const search = rawSearch.replace(/%/g, '').toLowerCase();
    let res = db.products.filter((p: any) => {
      return (p.name.toLowerCase().includes(search) || p.description.toLowerCase().includes(search)) && p.in_stock === true;
    });
    res.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return res;
  }

  // 14. SELECT * FROM products WHERE in_stock = true
  if (normalizedQuery.includes('SELECT * FROM products WHERE in_stock = true')) {
    let res = db.products.filter((p: any) => p.in_stock === true);
    res.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return res;
  }

  // 15. SELECT id, price, in_stock FROM products WHERE id = ANY(...)
  if (normalizedQuery.includes('WHERE id = ANY(')) {
    const ids = values[0];
    return db.products.filter((p: any) => ids.includes(p.id));
  }

  // 16. FROM users WHERE email = ...
  if (normalizedQuery.includes('FROM users WHERE email =')) {
    const email = values[0];
    return db.users.filter((u: any) => u.email === email);
  }

  // 17. INSERT INTO users
  if (normalizedQuery.startsWith('INSERT INTO users')) {
    const [name, email, password_hash, role] = values;
    const newUser = {
      id: db.users.length ? Math.max(...db.users.map((u: any) => u.id)) + 1 : 1,
      name,
      email,
      password_hash,
      role: role || 'user',
      created_at: new Date().toISOString()
    };
    db.users.push(newUser);
    writePgMockDb(db);
    return [newUser];
  }

  // 18. INSERT INTO orders
  if (normalizedQuery.startsWith('INSERT INTO orders')) {
    const [user_id, total, status, itemsStr, shippingStr] = values;
    const newOrder = {
      id: db.orders.length ? Math.max(...db.orders.map((o: any) => o.id)) + 1 : 1,
      user_id: user_id ? parseInt(user_id) : null,
      total: parseFloat(total),
      status: status || 'pending',
      items: typeof itemsStr === 'string' ? JSON.parse(itemsStr) : itemsStr,
      shipping_address: typeof shippingStr === 'string' ? JSON.parse(shippingStr) : shippingStr,
      created_at: new Date().toISOString()
    };
    db.orders.push(newOrder);
    writePgMockDb(db);
    return [newOrder];
  }

  // 19. SELECT * FROM orders WHERE user_id = ...
  if (normalizedQuery.includes('SELECT * FROM orders WHERE user_id =')) {
    const userId = parseInt(values[0]);
    let res = db.orders.filter((o: any) => o.user_id === userId);
    res.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return res;
  }

  // 20. JOIN orders and users
  if (normalizedQuery.includes('FROM orders o') && (normalizedQuery.includes('users u') || normalizedQuery.includes('JOIN users'))) {
    const orderIdMatch = normalizedQuery.match(/o\.id = __VAL__/) || normalizedQuery.match(/o\.id\s*=\s*\${.*?}/);
    if (orderIdMatch || normalizedQuery.includes('o.id =')) {
      const orderId = parseInt(values[0]);
      const order = db.orders.find((o: any) => o.id === orderId);
      if (!order) return [];
      const user = db.users.find((u: any) => u.id === order.user_id);
      return [{
        ...order,
        customer_name: user?.name || 'Guest',
        customer_email: user?.email || 'guest@example.com',
        user_name: user?.name || 'Guest',
        user_email: user?.email || 'guest@example.com'
      }];
    }

    let res = db.orders.map((o: any) => {
      const user = db.users.find((u: any) => u.id === o.user_id);
      return {
        ...o,
        customer_name: user?.name || 'Guest',
        customer_email: user?.email || 'guest@example.com',
        user_name: user?.name || 'Guest',
        user_email: user?.email || 'guest@example.com'
      };
    });
    res.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    if (normalizedQuery.includes('LIMIT 5')) {
      res = res.slice(0, 5);
    }
    return res;
  }

  // 21. UPDATE orders SET status =
  if (normalizedQuery.startsWith('UPDATE orders SET status =')) {
    const status = values[0];
    const id = parseInt(values[1]);
    const index = db.orders.findIndex((o: any) => o.id === id);
    if (index !== -1) {
      const updated = {
        ...db.orders[index],
        status
      };
      db.orders[index] = updated;
      writePgMockDb(db);
      return [updated];
    }
    return [];
  }

  console.log('UNHANDLED MOCK QUERY:', normalizedQuery, values);
  return [];
}

function getSql() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.log('DATABASE_URL is not set. Falling back to local mock_pg_db.json file.');
    return mockSql as any;
  }
  return neon(url);
}

export default getSql;

export async function initDB() {
  const sql = getSql();
  await sql`CREATE TABLE IF NOT EXISTS users (id SERIAL PRIMARY KEY)`;
  await sql`CREATE TABLE IF NOT EXISTS products (id SERIAL PRIMARY KEY)`;
  await sql`CREATE TABLE IF NOT EXISTS orders (id SERIAL PRIMARY KEY)`;
  await sql`CREATE TABLE IF NOT EXISTS wishlist (id SERIAL PRIMARY KEY)`;
}
