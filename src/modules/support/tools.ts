import { z } from 'zod';
import type { Actor } from '../../platform/actor.js';
import { AppError } from '../../platform/errors.js';
import { uuid } from '../../platform/schemas.js';
import type { Order, OrdersService } from '../orders/index.js';
import type { TrackingService } from '../tracking/index.js';
import type { ToolCall, ToolResult, ToolSpec } from './llm.js';

const input = z.object({ order_id: uuid });

const TOOLS = {
  get_order: 'Current status, payment, total and delay reason of an order.',
  get_order_timeline: 'Everything that has happened to an order so far, with times.',
  get_rider_position: 'Where the assigned rider is now. Null when there is no rider yet.',
  get_eta: 'Estimated seconds until the order arrives. Null when it is finished.',
} as const;
type ToolName = keyof typeof TOOLS;

/**
 * The tools a model may call for one actor. Each call checks ownership again with that actor,
 * so whatever the model was talked into asking for, it only sees what the customer may see.
 */
export class SupportTools {
  readonly specs: ToolSpec[] = Object.entries(TOOLS).map(([name, description]) => ({
    name,
    description,
    inputSchema: {
      type: 'object',
      properties: { order_id: { type: 'string', description: 'The order id' } },
      required: ['order_id'],
      additionalProperties: false,
    },
  }));

  constructor(
    private readonly actor: Actor,
    private readonly orders: OrdersService,
    private readonly tracking: TrackingService,
  ) {}

  async run(call: ToolCall): Promise<ToolResult> {
    try {
      if (!(call.name in TOOLS)) throw new AppError(404, 'UNKNOWN_TOOL', 'There is no such tool');
      const { order_id } = input.parse(call.input);
      const order = await this.orders.getFor(this.actor, order_id);
      const result = await this.read(call.name as ToolName, order);
      return { id: call.id, content: JSON.stringify(result), isError: false };
    } catch (err) {
      if (err instanceof AppError || err instanceof z.ZodError) {
        const code = err instanceof AppError ? err.code : 'INVALID_INPUT';
        return { id: call.id, content: JSON.stringify({ error: code }), isError: true };
      }
      throw err;
    }
  }

  private async read(name: ToolName, order: Order): Promise<object> {
    switch (name) {
      case 'get_order':
        // Free text such as addresses stays out: the answer does not need it.
        return {
          order_id: order.id,
          status: order.status,
          payment_status: order.paymentStatus,
          total: order.total,
          currency: order.currency,
          restaurant_name: order.restaurantName,
          has_rider: order.riderId !== null,
          delay_reason: await this.tracking.delayReason(order),
        };
      case 'get_order_timeline':
        return { events: await this.orders.timeline(order.id) };
      case 'get_rider_position':
        return { rider_position: await this.tracking.riderLocation(order) };
      case 'get_eta':
        return this.tracking.eta(order);
    }
  }
}
