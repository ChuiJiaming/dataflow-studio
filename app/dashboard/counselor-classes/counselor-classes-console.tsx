"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { IconFilter, IconSearch, IconUsers, IconX } from "@tabler/icons-react";
import { parseAsInteger, parseAsString, parseAsStringEnum, useQueryStates } from "nuqs";
import { toast } from "sonner";

import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { formatDateTimeInAppTimezone } from "@/lib/stat/datetime";

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: {
    message?: string;
  };
};

type CounselorClassItem = {
  id: string;
  counselorNo: string;
  counselorName: string;
  grade: string;
  className: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

type CounselorClassesPayload = {
  items: CounselorClassItem[];
  paging: {
    page: number;
    pageSize: number;
    total: number;
  };
  summary: {
    totalAll: number;
  };
};

const isActiveFilterValues = ["all", "true", "false"] as const;
type IsActiveFilter = (typeof isActiveFilterValues)[number];
const PAGINATION_WINDOW = 5;
const activeFilterLabelMap: Record<IsActiveFilter, string> = {
  all: "全部状态",
  true: "有效",
  false: "无效",
};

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

export function CounselorClassesConsole() {
  const [queryFilters, setQueryFilters] = useQueryStates(
    {
      keyword: parseAsString.withDefault(""),
      grade: parseAsString.withDefault(""),
      className: parseAsString.withDefault(""),
      isActive: parseAsStringEnum([...isActiveFilterValues]).withDefault("all"),
      page: parseAsInteger.withDefault(1),
    },
    {
      history: "replace",
    }
  );

  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<CounselorClassItem[]>([]);
  const [paging, setPaging] = useState({
    page: 1,
    pageSize: 15,
    total: 0,
  });
  const [summaryTotalAll, setSummaryTotalAll] = useState(0);

  const [keywordInput, setKeywordInput] = useState(queryFilters.keyword);
  const [gradeInput, setGradeInput] = useState(queryFilters.grade);
  const [classNameInput, setClassNameInput] = useState(queryFilters.className);

  const debouncedKeyword = useDebouncedValue(keywordInput, 350);
  const debouncedGrade = useDebouncedValue(gradeInput, 350);
  const debouncedClassName = useDebouncedValue(classNameInput, 350);

  useEffect(() => {
    setKeywordInput(queryFilters.keyword);
  }, [queryFilters.keyword]);

  useEffect(() => {
    setGradeInput(queryFilters.grade);
  }, [queryFilters.grade]);

  useEffect(() => {
    setClassNameInput(queryFilters.className);
  }, [queryFilters.className]);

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

  useEffect(() => {
    const normalizedGrade = debouncedGrade.trim();
    if (normalizedGrade !== gradeInput.trim()) {
      return;
    }
    if (normalizedGrade === queryFilters.grade) {
      return;
    }

    void setQueryFilters({
      grade: normalizedGrade,
      page: 1,
    });
  }, [debouncedGrade, gradeInput, queryFilters.grade, setQueryFilters]);

  useEffect(() => {
    const normalizedClassName = debouncedClassName.trim();
    if (normalizedClassName !== classNameInput.trim()) {
      return;
    }
    if (normalizedClassName === queryFilters.className) {
      return;
    }

    void setQueryFilters({
      className: normalizedClassName,
      page: 1,
    });
  }, [debouncedClassName, classNameInput, queryFilters.className, setQueryFilters]);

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
      if (queryFilters.grade.trim()) {
        search.set("grade", queryFilters.grade.trim());
      }
      if (queryFilters.className.trim()) {
        search.set("className", queryFilters.className.trim());
      }
      if (queryFilters.isActive !== "all") {
        search.set("isActive", queryFilters.isActive);
      }

      const payload = await requestJson<CounselorClassesPayload>(
        `/api/counselor-classes?${search.toString()}`
      );
      setItems(payload.items);
      setPaging(payload.paging);
      setSummaryTotalAll(payload.summary.totalAll);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载辅导员带班信息失败");
    } finally {
      setLoading(false);
    }
  }, [
    queryFilters.page,
    queryFilters.keyword,
    queryFilters.grade,
    queryFilters.className,
    queryFilters.isActive,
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

  const hasActiveFilters = Boolean(
    keywordInput.trim() ||
      gradeInput.trim() ||
      classNameInput.trim() ||
      queryFilters.isActive !== "all"
  );

  const paginationButtonClass =
    "inline-flex h-7 items-center justify-center gap-1 rounded-[min(var(--radius-md),12px)] border border-border bg-background px-2.5 text-[0.8rem] font-medium text-foreground transition hover:bg-muted";
  const pageNumberButtonClass =
    "inline-flex size-7 items-center justify-center rounded-md text-sm font-medium transition";

  return (
    <div className="min-h-[calc(100svh-var(--header-height)-var(--spacing)*4)] bg-muted/30">
      <div className="mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="rounded-xl border bg-card shadow-sm">
          <div className="border-b p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2">
              <IconFilter className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium text-foreground">筛选条件</span>
              <Badge variant="secondary" className="ml-2 text-xs">
                共 {summaryTotalAll.toLocaleString("zh-CN")} 条
              </Badge>
              <Badge variant="outline" className="text-xs">
                筛选后 {paging.total.toLocaleString("zh-CN")} 条
              </Badge>
              {hasActiveFilters ? (
                <Badge variant="secondary" className="text-xs">
                  已筛选
                </Badge>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-80 md:max-w-160">
                <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="counselorKeyword"
                  value={keywordInput}
                  onChange={event => setKeywordInput(event.target.value)}
                  placeholder="搜索工号/姓名/年级/班级"
                  className="border-border/80 pl-9"
                />
              </div>

              <div className="w-full md:w-40">
                <Input
                  id="counselorGrade"
                  value={gradeInput}
                  onChange={event => setGradeInput(event.target.value)}
                  placeholder="年级"
                  className="border-border/80 px-3"
                />
              </div>

              <div className="w-full md:w-60">
                <Input
                  id="counselorClassName"
                  value={classNameInput}
                  onChange={event => setClassNameInput(event.target.value)}
                  placeholder="班级"
                  className="border-border/80 px-3"
                />
              </div>

              <div className="w-full md:w-40">
                <Select
                  value={queryFilters.isActive}
                  onValueChange={value =>
                    void setQueryFilters({
                      isActive: (value || "all") as IsActiveFilter,
                      page: 1,
                    })
                  }
                >
                  <SelectTrigger id="counselorIsActive" className="w-full border-border/80 px-3">
                    <span className="flex-1 text-left">
                      {activeFilterLabelMap[queryFilters.isActive]}
                    </span>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部状态</SelectItem>
                    <SelectItem value="true">有效</SelectItem>
                    <SelectItem value="false">无效</SelectItem>
                  </SelectContent>
                </Select>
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
                    setGradeInput("");
                    setClassNameInput("");
                    void setQueryFilters({
                      keyword: "",
                      grade: "",
                      className: "",
                      isActive: "all",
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
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/40">
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    辅导员工号
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    辅导员姓名
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    年级
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    班级
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    状态
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    更新时间
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map(item => (
                  <tr className="transition-colors hover:bg-muted/50" key={item.id}>
                    <td className="whitespace-nowrap px-4 py-2.5 text-sm font-mono text-foreground">
                      {item.counselorNo}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-sm font-medium text-foreground">
                      {item.counselorName}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-foreground">
                      {item.grade}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-foreground">
                      {item.className}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-xs">
                      <Badge variant={item.isActive ? "secondary" : "outline"}>
                        {item.isActive ? "有效" : "无效"}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-xs text-muted-foreground">
                      {displayDate(item.updatedAt)}
                    </td>
                  </tr>
                ))}
                {items.length === 0 ? (
                  <tr>
                    <td className="px-4 py-16 text-center" colSpan={6}>
                      <div className="flex flex-col items-center gap-3">
                        <IconUsers className="h-12 w-12 text-muted-foreground/50" />
                        <div>
                          <p className="text-sm font-medium text-foreground">
                            {loading ? "数据加载中..." : "暂无辅导员带班数据"}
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
