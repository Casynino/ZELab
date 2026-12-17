'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/response');
const svc = require('../services/competition.service');

// Sales competitions (18 Dec 2026). Management, real names and prize payments are the owner's (routes check
// ADMIN); a rep reads only their own competitions, where every other rep is a number.

const list = asyncHandler(async (_req, res) => ok(res, await svc.list()));
const detail = asyncHandler(async (req, res) => ok(res, await svc.detail(req.params.id)));
const create = asyncHandler(async (req, res) => created(res, await svc.create(req.body, req.user, req)));
const update = asyncHandler(async (req, res) => ok(res, await svc.update(req.params.id, req.body, req.user, req)));
const addParticipants = asyncHandler(async (req, res) => ok(res, await svc.addParticipants(req.params.id, req.body.salesRepIds, req.user, req)));
const removeParticipant = asyncHandler(async (req, res) => ok(res, await svc.removeParticipant(req.params.id, req.params.salesRepId, req.user, req)));
const cancel = asyncHandler(async (req, res) => ok(res, await svc.cancel(req.params.id, req.body.reason, req.user, req)));
const finalize = asyncHandler(async (req, res) => ok(res, await svc.finalizeNow(req.params.id, req.user, req)));
const recount = asyncHandler(async (req, res) => ok(res, await svc.recount(req.params.id, req.body.reason, req.user, req)));
const payPrize = asyncHandler(async (req, res) => ok(res, await svc.payPrize(req.params.resultId, req.body, req.user, req)));

const mine = asyncHandler(async (req, res) => ok(res, await svc.mine(req.user.salesRepId)));
const mineOne = asyncHandler(async (req, res) => ok(res, await svc.mineOne(req.params.id, req.user.salesRepId)));

module.exports = { list, detail, create, update, addParticipants, removeParticipant, cancel, finalize, recount, payPrize, mine, mineOne };
