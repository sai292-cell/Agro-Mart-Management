import { CashDrawerSession } from '../models/CashDrawerSession.js';
import { calculateCashMovements } from '../utils/cashbookUtils.js';
import { safeQueryString } from '../utils/securityUtils.js';

export async function getDailyClosingSummary(req, res, next) {
  try {
    const shopId = req.user.shopId;
    const rawDate = safeQueryString(req.query.date);
    const targetDateStr = rawDate || new Date().toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDateStr)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_DATE', message: 'Date must be in YYYY-MM-DD format.' },
      });
    }
    const startOfDay = new Date(`${targetDateStr}T00:00:00.000Z`);
    const endOfDay = new Date(`${targetDateStr}T23:59:59.999Z`);
    if (Number.isNaN(startOfDay.getTime())) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_DATE', message: 'Invalid calendar date provided.' },
      });
    }

    // Find any drawer sessions for this date
    const session = await CashDrawerSession.findOne({
      shopId,
      openedAt: { $gte: startOfDay, $lte: endOfDay },
    })
      .populate('openedBy', 'name email role')
      .populate('closedBy', 'name email role')
      .sort({ openedAt: -1 })
      .lean();

    const movements = await calculateCashMovements(shopId, startOfDay, endOfDay);

    const openingCashPaise = session ? session.openingCashPaise : 0;
    const totalCashInflowPaise = movements.cash.inflows.totalInflowPaise;
    const totalCashOutflowPaise = movements.cash.outflows.totalOutflowPaise;
    const expectedClosingCashPaise = openingCashPaise + totalCashInflowPaise - totalCashOutflowPaise;

    const actualCountedCashPaise = session?.status === 'CLOSED' ? session.closingCashCountedPaise : null;
    const cashVariancePaise =
      session?.status === 'CLOSED' ? session.variancePaise : null;

    res.json({
      success: true,
      data: {
        date: targetDateStr,
        session: session
          ? {
              id: session._id,
              sessionNumber: session.sessionNumber,
              status: session.status,
              openedAt: session.openedAt,
              openedBy: session.openedBy,
              closedAt: session.closedAt,
              closedBy: session.closedBy,
              closingNotes: session.closingNotes,
            }
          : null,
        reconciliation: {
          openingCashPaise,
          cashSalesPaise: movements.cash.inflows.salesPaise,
          cashCreditCollectionsPaise: movements.cash.inflows.collectionsPaise,
          totalCashInflowPaise,
          cashSupplierPaymentsPaise: movements.cash.outflows.supplierPaymentsPaise,
          cashExpensesPaise: movements.cash.outflows.expensesPaise,
          cashRefundsPaise: movements.cash.outflows.refundsPaise,
          totalCashOutflowPaise,
          expectedClosingCashPaise,
          actualCountedCashPaise,
          cashVariancePaise,
          isReconciled: session?.status === 'CLOSED' && cashVariancePaise === 0,
          hasVariance: session?.status === 'CLOSED' && cashVariancePaise !== 0,
        },
        digitalChannels: {
          upi: movements.upi,
          bank: movements.bank,
        },
        credit: movements.credit,
        counts: movements.counts,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getDailyClosingHistory(req, res, next) {
  try {
    const shopId = req.user.shopId;
    const limit = Math.min(60, Math.max(1, parseInt(req.query.limit, 10) || 30));

    const sessions = await CashDrawerSession.find({
      shopId,
      status: 'CLOSED',
    })
      .populate('openedBy', 'name email')
      .populate('closedBy', 'name email')
      .sort({ closedAt: -1 })
      .limit(limit)
      .lean();

    res.json({ success: true, data: sessions });
  } catch (error) {
    next(error);
  }
}
