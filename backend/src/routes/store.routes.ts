import { Router } from 'express';
import * as storeController from '../controllers/store.controller';
import { authenticate } from '../middleware/authMiddleware';
import { ownerOnly } from '../middleware/adminCheck';
import { walletLimiter } from '../middleware/rateLimiter';

const router = Router();

router.get('/items', storeController.listItems);
router.post('/redeem', authenticate, walletLimiter, storeController.redeemItem);

router.post('/codes', authenticate, ownerOnly, storeController.addCode);
router.get('/codes', authenticate, ownerOnly, storeController.listAllCodes);

export default router;
