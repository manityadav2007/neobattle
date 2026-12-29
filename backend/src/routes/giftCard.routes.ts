import { Router } from 'express';
import * as giftCardController from '../controllers/giftCard.controller';
import { authenticate } from '../middleware/authMiddleware';
import { adminOnly } from '../middleware/adminCheck';
import { walletLimiter } from '../middleware/rateLimiter';

const router = Router();

router.get('/list', giftCardController.listGiftCards);
router.get('/all', authenticate, adminOnly, giftCardController.listAllGiftCards);
router.post('/create', authenticate, adminOnly, giftCardController.createGiftCard);
router.patch('/:id', authenticate, adminOnly, giftCardController.updateGiftCard);
router.post('/redeem', authenticate, walletLimiter, giftCardController.redeemGiftCard);
router.get('/redemptions/mine', authenticate, giftCardController.listMyRedemptions);
router.get('/redemptions', authenticate, adminOnly, giftCardController.listRedemptions);
router.patch('/redemptions/:id', authenticate, adminOnly, giftCardController.updateRedemptionStatus);

export default router;
