import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as supportController from '../controllers/support.controller';
import { authenticate } from '../middleware/authMiddleware';
import { ownerOnly } from '../middleware/adminCheck';

const router = Router();

// Strict per-IP limit for unauthenticated ticket creation: 5 tickets per hour
const supportTicketLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many support tickets submitted from this IP. Please try again in an hour.',
  },
});

router.post('/', supportTicketLimiter, supportController.createTicket);
router.get('/', authenticate, ownerOnly, supportController.listTickets);
router.patch('/:id/resolve', authenticate, ownerOnly, supportController.resolveTicket);
router.delete('/:id', authenticate, ownerOnly, supportController.deleteTicket);

export default router;
