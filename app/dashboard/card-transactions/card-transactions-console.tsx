"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import {
  IconCalendar,
  IconCopy,
  IconFilter,
  IconSearch,
  IconUsers,
  IconX,
} from "@tabler/icons-react";
import { parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import { toast } from "sonner";

import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { formatDateTimeInAppTimezone } from "@/lib/stat/datetime";
import { cn } from "@/lib/utils";

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: {
    message?: string;
  };
};

type CardTransactionItem = {
  id: string;
  sourceTxnId: string;
  studentNo: string;
  txnTime: string;
  amount: string;
  terminalName?: string | null;
  txnType: string;
  student: {
    name: string;
    collegeName: string;
    grade: string;
    className: string;
  };
};

type CardTransactionsPayload = {
  items: CardTransactionItem[];
  paging: {
    page: number;
    pageSize: number;
    total: number;
  };
  summary: {
    totalAll: number;
    dataRange: {
      startDate: string | null;
      endDate: string | null;
    };
  };
};

const PAGINATION_WINDOW = 5;

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });

  const body = (await response.json()) as ApiEnvelope<T>;
  if (!response.ok || !body.success) {
    throw new Error(body.error?.message || `Request failed (${response.status})`);
  }

  return body.data;
}

function displayDate(value?: string | null) {
  return formatDateTimeInAppTimezone(value);
}

function displayAmount(value: string) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) {
    return value;
  }
  return amount.toFixed(2);
}

function displaySourceTxnTail(sourceTxnId: string) {
  const digitsOnly = sourceTxnId.replace(/\D/g, "");
  if (digitsOnly.length >= 7) {
    return digitsOnly.slice(-8);
  }

  return sourceTxnId.slice(-8);
}

function parseDateValue(value: string) {
  if (!value) {
    return undefined;
  }

  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) {
    return undefined;
  }

  return new Date(year, month - 1, day);
}

function clampDateToRange(
  value: string,
  range: { startDate: string; endDate: string } | null
) {
  if (!value || !range) {
    return value;
  }
  if (value < range.startDate) {
    return range.startDate;
  }
  if (value > range.endDate) {
    return range.endDate;
  }
  return value;
}

function buildPaginationPages(currentPage: number, totalPages: number) {
  if (totalPages <= PAGINATION_WINDOW) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  let start = Math.max(1, currentPage - Math.floor(PAGINATION_WINDOW / 2));
  let end = start + PAGINATION_WINDOW - 1;

  if (end > totalPages) {
    end = totalPages;
    start = end - PAGINATION_WINDOW + 1;
  }

  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

type DatePickerFieldProps = {
  id: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  disabledDate?: (date: Date) => boolean;
};

function DatePickerField({
  id,
  value,
  placeholder,
  onChange,
  disabledDate,
}: DatePickerFieldProps) {
  const selectedDate = parseDateValue(value);

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            id={id}
            variant="outline"
            className={cn(
              "h-8 w-full justify-start border-border/80 px-3 text-left font-normal",
              !selectedDate && "text-muted-foreground"
            )}
          />
        }
      >
        <IconCalendar data-icon="inline-start" />
        {selectedDate ? format(selectedDate, "yyyy-MM-dd") : placeholder}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar
          mode="single"
          selected={selectedDate}
          captionLayout="dropdown"
          disabled={disabledDate}
          onSelect={date => onChange(date ? format(date, "yyyy-MM-dd") : "")}
        />
      </PopoverContent>
    </Popover>
  );
}

export function CardTransactionsConsole() {
  const [queryFilters, setQueryFilters] = useQueryStates(
    {
      keyword: parseAsString.withDefault(""),
      startDate: parseAsString.withDefault(""),
      endDate: parseAsString.withDefault(""),
      page: parseAsInteger.withDefault(1),
    },
    {
      history: "replace",
    }
  );

  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<CardTransactionItem[]>([]);
  const [paging, setPaging] = useState({
    page: 1,
    pageSize: 12,
    total: 0,
  });
  const [summary, setSummary] = useState<{
    totalAll: number;
    dataRange: {
      startDate: string | null;
      endDate: string | null;
    };
  }>({
    totalAll: 0,
    dataRange: {
      startDate: null,
      endDate: null,
    },
  });

  const [keywordInput, setKeywordInput] = useState(queryFilters.keyword);

  const debouncedKeyword = useDebouncedValue(keywordInput, 350);

  useEffect(() => {
    setKeywordInput(queryFilters.keyword);
  }, [queryFilters.keyword]);

  useEffect(() => {
    const normalizedKeyword = debouncedKeyword.trim();
    if (normalizedKeyword !== keywordInput.trim()) {
      return;
    }
    if (normalizedKeyword === queryFilters.keyword) {
      return;
    }

    void setQueryFilters({
      keyword: normalizedKeyword,
      page: 1,
    });
  }, [debouncedKeyword, keywordInput, queryFilters.keyword, setQueryFilters]);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const search = new URLSearchParams({
        page: String(queryFilters.page),
        pageSize: String(paging.pageSize),
      });

      if (queryFilters.keyword.trim()) {
        search.set("keyword", queryFilters.keyword.trim());
      }
      if (queryFilters.startDate) {
        search.set("startDate", queryFilters.startDate);
      }
      if (queryFilters.endDate) {
        search.set("endDate", queryFilters.endDate);
      }

      const payload = await requestJson<CardTransactionsPayload>(
        `/api/card-transactions?${search.toString()}`
      );
      setItems(payload.items);
      setPaging(payload.paging);
      setSummary(payload.summary);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载一卡通消费信息失败");
    } finally {
      setLoading(false);
    }
  }, [
    queryFilters.page,
    queryFilters.keyword,
    queryFilters.startDate,
    queryFilters.endDate,
    paging.pageSize,
  ]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  const totalPages = useMemo(() => {
    return Math.max(1, Math.ceil(paging.total / paging.pageSize));
  }, [paging.pageSize, paging.total]);

  const pageNumbers = useMemo(
    () => buildPaginationPages(queryFilters.page, totalPages),
    [queryFilters.page, totalPages]
  );

  const availableDateRange = useMemo(() => {
    if (!summary.dataRange.startDate || !summary.dataRange.endDate) {
      return null;
    }
    return {
      startDate: summary.dataRange.startDate,
      endDate: summary.dataRange.endDate,
    };
  }, [summary.dataRange.endDate, summary.dataRange.startDate]);
  const isUsingDefaultDateRange = useMemo(() => {
    if (!availableDateRange) {
      return !queryFilters.startDate && !queryFilters.endDate;
    }

    const effectiveStartDate =
      queryFilters.startDate || availableDateRange.startDate;
    const effectiveEndDate = queryFilters.endDate || availableDateRange.endDate;

    return (
      effectiveStartDate === availableDateRange.startDate &&
      effectiveEndDate === availableDateRange.endDate
    );
  }, [
    availableDateRange,
    queryFilters.endDate,
    queryFilters.startDate,
  ]);
  const hasActiveFilters = Boolean(
    keywordInput.trim() ||
      !isUsingDefaultDateRange
  );
  const effectiveFilterRangeText = useMemo(() => {
    if (!availableDateRange) {
      return "筛选区间：暂无";
    }
    const startDate = queryFilters.startDate || availableDateRange.startDate;
    const endDate = queryFilters.endDate || availableDateRange.endDate;
    return `筛选区间：${startDate} ~ ${endDate}`;
  }, [availableDateRange, queryFilters.endDate, queryFilters.startDate]);
  const sourceDataRangeText = useMemo(() => {
    if (!availableDateRange) {
      return "原始区间：暂无";
    }
    return `原始区间：${availableDateRange.startDate} ~ ${availableDateRange.endDate}`;
  }, [availableDateRange]);

  useEffect(() => {
    if (!availableDateRange) {
      return;
    }

    const nextStartDateRaw =
      queryFilters.startDate || availableDateRange.startDate;
    const nextEndDateRaw =
      queryFilters.endDate || availableDateRange.endDate;
    const nextStartDate = clampDateToRange(
      nextStartDateRaw,
      availableDateRange
    );
    const nextEndDateClamped = clampDateToRange(
      nextEndDateRaw,
      availableDateRange
    );
    const nextEndDate =
      nextStartDate &&
      nextEndDateClamped &&
      nextEndDateClamped < nextStartDate
        ? nextStartDate
        : nextEndDateClamped;

    if (
      nextStartDate === queryFilters.startDate &&
      nextEndDate === queryFilters.endDate
    ) {
      return;
    }

    void setQueryFilters({
      startDate: nextStartDate,
      endDate: nextEndDate,
      page: 1,
    });
  }, [
    availableDateRange,
    queryFilters.endDate,
    queryFilters.startDate,
    setQueryFilters,
  ]);

  const paginationButtonClass =
    "inline-flex h-7 items-center justify-center gap-1 rounded-[min(var(--radius-md),12px)] border border-border bg-background px-2.5 text-[0.8rem] font-medium text-foreground transition hover:bg-muted";
  const pageNumberButtonClass =
    "inline-flex size-7 items-center justify-center rounded-md text-sm font-medium transition";

  const handleCopySourceTxnId = useCallback(async (sourceTxnId: string) => {
    try {
      await navigator.clipboard.writeText(sourceTxnId);
      toast.success("交易号已复制");
    } catch {
      toast.error("复制失败，请手动复制");
    }
  }, []);

  return (
    <div className="min-h-[calc(100svh-var(--header-height)-var(--spacing)*4)] bg-muted/30">
      <div className="mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="rounded-xl border bg-card shadow-sm">
          <div className="border-b p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2">
              <IconFilter className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium text-foreground">筛选条件</span>
              <Badge variant="secondary" className="ml-2 text-xs">
                共 {summary.totalAll.toLocaleString("zh-CN")} 条
              </Badge>
              <Badge variant="outline" className="text-xs">
                筛选后 {paging.total.toLocaleString("zh-CN")} 条
              </Badge>
              {hasActiveFilters ? (
                <Badge variant="secondary" className="text-xs">
                  已筛选
                </Badge>
              ) : null}
              <div className="ml-auto flex flex-wrap items-center justify-end gap-2 text-xs">
                <Badge variant="outline" className="font-normal text-foreground">
                  {sourceDataRangeText}
                </Badge>
                <Badge variant="secondary" className="font-normal">
                  {effectiveFilterRangeText}
                </Badge>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-80 md:max-w-160">
                <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="txnKeyword"
                  value={keywordInput}
                  onChange={event => setKeywordInput(event.target.value)}
                  placeholder="搜索交易号/学号/终端/交易类型/学生姓名"
                  className="border-border/80 pl-9"
                />
              </div>

              <div className="w-full md:w-44">
                <DatePickerField
                  id="txnStartDate"
                  value={queryFilters.startDate}
                  placeholder="开始日期"
                  disabledDate={date => {
                    if (!availableDateRange) {
                      return true;
                    }
                    const value = format(date, "yyyy-MM-dd");
                    if (
                      value < availableDateRange.startDate ||
                      value > availableDateRange.endDate
                    ) {
                      return true;
                    }
                    if (queryFilters.endDate && value > queryFilters.endDate) {
                      return true;
                    }
                    return false;
                  }}
                  onChange={value =>
                    void setQueryFilters({
                      startDate: value,
                      page: 1,
                    })
                  }
                />
              </div>

              <div className="w-full md:w-44">
                <DatePickerField
                  id="txnEndDate"
                  value={queryFilters.endDate}
                  placeholder="结束日期"
                  disabledDate={date => {
                    if (!availableDateRange) {
                      return true;
                    }
                    const value = format(date, "yyyy-MM-dd");
                    if (
                      value < availableDateRange.startDate ||
                      value > availableDateRange.endDate
                    ) {
                      return true;
                    }
                    if (queryFilters.startDate && value < queryFilters.startDate) {
                      return true;
                    }
                    return false;
                  }}
                  onChange={value =>
                    void setQueryFilters({
                      endDate: value,
                      page: 1,
                    })
                  }
                />
              </div>

              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  title="清除筛选"
                  className="size-8 bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive"
                  onClick={() => {
                    setKeywordInput("");
                    void setQueryFilters({
                      keyword: "",
                      startDate: availableDateRange?.startDate ?? "",
                      endDate: availableDateRange?.endDate ?? "",
                      page: 1,
                    });
                  }}
                >
                  <IconX className="h-4 w-4" />
                </Button>
              ) : null}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-[1160px] w-full">
              <thead>
                <tr className="border-b bg-muted/40">
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    源交易号
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    学号
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    学生信息
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    交易时间
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    金额
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    交易类型
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    终端
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map(item => (
                  <tr className="transition-colors hover:bg-muted/50" key={item.id}>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs font-mono text-foreground">
                      <div className="flex items-center gap-1.5">
                        <span>{`...${displaySourceTxnTail(item.sourceTxnId)}`}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-6 text-muted-foreground hover:text-foreground"
                          title="复制原交易号"
                          onClick={() => void handleCopySourceTxnId(item.sourceTxnId)}
                        >
                          <IconCopy className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-sm font-mono text-foreground">
                      {item.studentNo}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-foreground">
                      <div className="font-medium">{item.student.name}</div>
                      <div className="text-muted-foreground">
                        {item.student.collegeName} / {item.student.grade} / {item.student.className}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-foreground">
                      {displayDate(item.txnTime)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-foreground">
                      ¥ {displayAmount(item.amount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-foreground">
                      {item.txnType}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-xs text-muted-foreground">
                      {item.terminalName || "-"}
                    </td>
                  </tr>
                ))}
                {items.length === 0 ? (
                  <tr>
                    <td className="px-4 py-16 text-center" colSpan={7}>
                      <div className="flex flex-col items-center gap-3">
                        <IconUsers className="h-12 w-12 text-muted-foreground/50" />
                        <div>
                          <p className="text-sm font-medium text-foreground">
                            {loading ? "数据加载中..." : "暂无一卡通消费数据"}
                          </p>
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col items-center justify-between gap-4 border-t px-4 py-4 sm:flex-row sm:px-5">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>每页展示</span>
              <span className="font-medium text-foreground">{paging.pageSize}</span>
              <span>条，第</span>
              <span className="font-medium text-foreground">{queryFilters.page}</span>
              <span>页，共</span>
              <span className="font-medium text-foreground">{paging.total}</span>
              <span>条</span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={paginationButtonClass}
                disabled={queryFilters.page <= 1 || loading}
                onClick={() =>
                  void setQueryFilters({
                    page: Math.max(1, queryFilters.page - 1),
                  })
                }
              >
                上一页
              </Button>
              <div className="flex items-center gap-1">
                {pageNumbers.map(pageNumber => (
                  <Button
                    type="button"
                    key={pageNumber}
                    size="sm"
                    variant={pageNumber === queryFilters.page ? "default" : "ghost"}
                    className={pageNumberButtonClass}
                    disabled={loading}
                    onClick={() =>
                      void setQueryFilters({
                        page: pageNumber,
                      })
                    }
                  >
                    {pageNumber}
                  </Button>
                ))}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={paginationButtonClass}
                disabled={queryFilters.page >= totalPages || loading}
                onClick={() =>
                  void setQueryFilters({
                    page: queryFilters.page + 1,
                  })
                }
              >
                下一页
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
