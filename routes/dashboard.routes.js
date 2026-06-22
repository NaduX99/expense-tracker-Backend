const router = require('express').Router();
const pool = require('../db');

// ── GET /api/dashboard/summary/:month ────────────────────────────
// Get monthly summary using vw_monthly_summary view
router.get('/summary/:month', async (req, res) => {
  const { month } = req.params;
  try {
    const [rows] = await pool.query(
      'SELECT total_income, total_expense, remaining_balance FROM vw_monthly_summary WHERE user_id = ? AND month_key = ?',
      [req.user.user_id, month]
    );
    res.json({ success: true, data: rows[0] || { total_income: 0, total_expense: 0, remaining_balance: 0 } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── GET /api/dashboard/category-spending/:month ──────────────────
// Get budget vs actual spend per category using sp_category_cursor_summary
router.get('/category-spending/:month', async (req, res) => {
  const { month } = req.params;
  try {
    const [result] = await pool.query(
      'CALL sp_category_cursor_summary(?, ?)',
      [req.user.user_id, month]
    );
    res.json({ success: true, data: result[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── GET /api/dashboard/alerts ────────────────────────────────────
// Get unread alerts
router.get('/alerts', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT a.alert_id, c.category_name, a.month_key, a.alert_message, a.alert_date 
       FROM ALERTS a
       JOIN CATEGORY c ON a.category_id = c.category_id
       WHERE a.user_id = ? 
       ORDER BY a.alert_date DESC LIMIT 10`,
      [req.user.user_id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── GET /api/dashboard/trends ────────────────────────────────────
// Get monthly income vs expense trends
router.get('/trends', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT month_key, total_income, total_expense, remaining_balance FROM vw_monthly_summary WHERE user_id = ? ORDER BY month_key ASC LIMIT 12',
      [req.user.user_id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/dashboard/bi/:month
// Business Intelligence dashboard dataset for one user and one month.
router.get('/bi/:month', async (req, res) => {
  const { month } = req.params;
  const userId = req.user.user_id;

  try {
    const [[summaryRows], [categoryRows], [budgetRows], [trendRows], [topExpenseRows], [alertRows]] = await Promise.all([
      pool.query(
        `SELECT total_income, total_expense, remaining_balance
         FROM vw_monthly_summary
         WHERE user_id = ? AND month_key = ?`,
        [userId, month]
      ),
      pool.query(
        `SELECT c.category_name, SUM(e.amount) AS total_spent,
                ROUND((SUM(e.amount) / NULLIF(month_total.total_expense, 0)) * 100, 2) AS spend_percentage
         FROM EXPENSE e
         JOIN CATEGORY c ON c.category_id = e.category_id
         JOIN (
           SELECT user_id, SUM(amount) AS total_expense
           FROM EXPENSE
           WHERE user_id = ? AND DATE_FORMAT(expense_date, '%Y-%m') = ?
           GROUP BY user_id
         ) month_total ON month_total.user_id = e.user_id
         WHERE e.user_id = ? AND DATE_FORMAT(e.expense_date, '%Y-%m') = ?
         GROUP BY c.category_id, c.category_name, month_total.total_expense
         ORDER BY total_spent DESC`,
        [userId, month, userId, month]
      ),
      pool.query(
        `SELECT category_name, budget_amount, total_spent, remaining_budget, budget_status
         FROM vw_category_spending
         WHERE user_id = ? AND month_key = ?
         ORDER BY total_spent DESC`,
        [userId, month]
      ),
      pool.query(
        `SELECT month_key, total_income, total_expense, remaining_balance
         FROM vw_monthly_summary
         WHERE user_id = ?
         ORDER BY month_key ASC
         LIMIT 12`,
        [userId]
      ),
      pool.query(
        `SELECT e.expense_id, c.category_name, e.amount, e.expense_date, e.note
         FROM EXPENSE e
         JOIN CATEGORY c ON c.category_id = e.category_id
         WHERE e.user_id = ? AND DATE_FORMAT(e.expense_date, '%Y-%m') = ?
         ORDER BY e.amount DESC
         LIMIT 5`,
        [userId, month]
      ),
      pool.query(
        `SELECT a.alert_id, c.category_name, a.month_key, a.alert_message, a.alert_date
         FROM ALERTS a
         JOIN CATEGORY c ON c.category_id = a.category_id
         WHERE a.user_id = ? AND a.month_key = ?
         ORDER BY a.alert_date DESC
         LIMIT 5`,
        [userId, month]
      )
    ]);

    const summary = summaryRows[0] || { total_income: 0, total_expense: 0, remaining_balance: 0 };
    const totalIncome = Number(summary.total_income) || 0;
    const totalExpense = Number(summary.total_expense) || 0;
    const remainingBalance = Number(summary.remaining_balance) || 0;
    const savingsRate = totalIncome > 0 ? (remainingBalance / totalIncome) * 100 : 0;
    const expenseRatio = totalIncome > 0 ? (totalExpense / totalIncome) * 100 : 0;

    res.json({
      success: true,
      data: {
        month,
        summary: {
          ...summary,
          savings_rate: Number(savingsRate.toFixed(2)),
          expense_ratio: Number(expenseRatio.toFixed(2))
        },
        categories: categoryRows,
        budgets: budgetRows,
        trends: trendRows,
        topExpenses: topExpenseRows,
        alerts: alertRows
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});
module.exports = router;

