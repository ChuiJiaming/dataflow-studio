import { TxnStatus } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { VALID_TXN_TYPES } from "@/lib/stat/constants";
import { shanghaiDayKey } from "@/lib/stat/date";

export type TransactionDateRange = {
  startDate: string;
  endDate: string;
};

export async function getValidTransactionDateRange(): Promise<TransactionDateRange | null> {
  const aggregate = await prisma.cardTransaction.aggregate({
    where: {
      txnStatus: TxnStatus.SUCCESS,
      txnType: {
        in: [...VALID_TXN_TYPES],
      },
    },
    _min: {
      txnTime: true,
    },
    _max: {
      txnTime: true,
    },
  });

  const minTxnTime = aggregate._min.txnTime;
  const maxTxnTime = aggregate._max.txnTime;

  if (!minTxnTime || !maxTxnTime) {
    return null;
  }

  return {
    startDate: shanghaiDayKey(minTxnTime),
    endDate: shanghaiDayKey(maxTxnTime),
  };
}
