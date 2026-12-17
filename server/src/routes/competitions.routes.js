'use strict';

const express = require('express');
const { z } = require('zod');
const { authenticate } = require('../middleware/auth');
const { requireRoles, ROLES } = require('../middleware/authorize');
const validate = require('../middleware/validate');
const ctrl = require('../controllers/competitions.controller');

const router = express.Router();
// Only the owner manages competitions, sees real names and pays prizes. Warehouse staff have no part in them.
const admin = requireRoles(ROLES.ADMIN);
const reps = requireRoles(ROLES.SALES_REP);

const id = z.string().min(1).max(64);
const when = z.string().min(1).max(40);
const rules = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(1000).nullable().optional(),
  startsAt: when,
  endsAt: when,
  metric: z.enum(['BOXES', 'SALES_VALUE']).optional(),
  threshold: z.coerce.number().finite().min(0).max(1e12),
  thresholdRule: z.enum(['GT', 'GTE']).optional(),
  brandIds: z.array(id).max(50).optional(),
  prizes: z.array(z.object({ amount: z.coerce.number().finite().positive().max(1e8) })).min(1).max(10),
  participants: z.union([z.literal('ALL_ACTIVE'), z.array(id).max(500)]).optional(),
});
const reason = { body: z.object({ reason: z.string().trim().min(1).max(500) }) };
const params = { params: z.object({ id }) };

router.use(authenticate);

// A rep's own (registered before /:id so "me" is never read as an id).
router.get('/me', reps, ctrl.mine);
router.get('/me/:id', reps, validate(params), ctrl.mineOne);

router.get('/', admin, ctrl.list);
router.post('/', admin, validate({ body: rules }), ctrl.create);
router.post('/results/:resultId/pay', admin, validate({
  params: z.object({ resultId: id }),
  body: z.object({ accountId: id, occurredAt: z.string().max(40).optional(), clientKey: z.string().max(100).optional() }),
}), ctrl.payPrize);
router.get('/:id', admin, validate(params), ctrl.detail);
router.patch('/:id', admin, validate({ ...params, body: rules.partial().omit({ participants: true }) }), ctrl.update);
router.post('/:id/participants', admin, validate({ ...params, body: z.object({ salesRepIds: z.array(id).min(1).max(500) }) }), ctrl.addParticipants);
router.delete('/:id/participants/:salesRepId', admin, validate({ params: z.object({ id, salesRepId: id }) }), ctrl.removeParticipant);
router.post('/:id/cancel', admin, validate({ ...params, ...reason }), ctrl.cancel);
router.post('/:id/finalize', admin, validate(params), ctrl.finalize);
router.post('/:id/recount', admin, validate({ ...params, ...reason }), ctrl.recount);

module.exports = router;
