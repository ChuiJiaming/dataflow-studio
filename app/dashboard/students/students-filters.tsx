'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { IconFilter, IconSearch, IconX } from '@tabler/icons-react';

import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

type StudentsFiltersProps = {
  gradeOptions: string[];
  totalAll: number;
  filteredTotal: number;
  canFilterCollegeCode?: boolean;
};

function sanitizeCollegeCodeInput(rawValue: string) {
  return rawValue.replace(/\D/g, '').slice(0, 6);
}

function normalizeGrade(rawValue: string | null) {
  const value = (rawValue ?? '').trim();
  if (!value || value === 'all' || value === '全部' || value === '全部年级') {
    return '';
  }
  return value.slice(0, 16);
}

export function StudentsFilters({
  gradeOptions,
  totalAll,
  filteredTotal,
  canFilterCollegeCode = true,
}: StudentsFiltersProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const currentKeyword = useMemo(
    () => (searchParams.get('keyword') ?? '').trim().slice(0, 64),
    [searchParams]
  );
  const currentGrade = useMemo(
    () => normalizeGrade(searchParams.get('grade')),
    [searchParams]
  );
  const currentCollegeCode = useMemo(
    () =>
      canFilterCollegeCode
        ? sanitizeCollegeCodeInput(searchParams.get('collegeCode') ?? '')
        : '',
    [canFilterCollegeCode, searchParams]
  );

  const [keywordInput, setKeywordInput] = useState(currentKeyword);
  const [collegeCodeInput, setCollegeCodeInput] = useState(currentCollegeCode);

  const debouncedKeyword = useDebouncedValue(keywordInput, 350);
  const debouncedCollegeCode = useDebouncedValue(collegeCodeInput, 350);

  useEffect(() => {
    setKeywordInput(currentKeyword);
  }, [currentKeyword]);

  useEffect(() => {
    setCollegeCodeInput(currentCollegeCode);
  }, [currentCollegeCode]);

  const updateUrl = useCallback(
    (input: { keyword: string; grade: string; collegeCode: string }) => {
      const nextKeyword = input.keyword.trim().slice(0, 64);
      const nextGrade = normalizeGrade(input.grade);
      const nextCollegeCode = canFilterCollegeCode
        ? sanitizeCollegeCodeInput(input.collegeCode)
        : '';

      const params = new URLSearchParams();
      params.set('page', '1');
      if (nextKeyword) {
        params.set('keyword', nextKeyword);
      }
      if (nextGrade) {
        params.set('grade', nextGrade);
      }
      if (nextCollegeCode) {
        params.set('collegeCode', nextCollegeCode);
      }

      const nextUrl = params.toString()
        ? `${pathname}?${params.toString()}`
        : pathname;
      const currentUrl = searchParams.toString()
        ? `${pathname}?${searchParams.toString()}`
        : pathname;

      if (nextUrl === currentUrl) {
        return;
      }

      router.replace(nextUrl, { scroll: false });
    },
    [canFilterCollegeCode, pathname, router, searchParams]
  );

  useEffect(() => {
    if (canFilterCollegeCode) {
      return;
    }
    if (!searchParams.get('collegeCode')) {
      return;
    }
    updateUrl({
      keyword: currentKeyword,
      grade: currentGrade,
      collegeCode: '',
    });
  }, [
    canFilterCollegeCode,
    currentGrade,
    currentKeyword,
    searchParams,
    updateUrl,
  ]);

  useEffect(() => {
    const normalizedKeyword = debouncedKeyword.trim();
    const normalizedCollegeCode =
      sanitizeCollegeCodeInput(debouncedCollegeCode);
    const normalizedKeywordInput = keywordInput.trim();
    const normalizedCollegeCodeInput =
      sanitizeCollegeCodeInput(collegeCodeInput);

    // Ignore stale debounced values (e.g. right after clicking "清除筛选")
    // to prevent old filter values from being written back into the URL.
    if (
      normalizedKeyword !== normalizedKeywordInput ||
      normalizedCollegeCode !== normalizedCollegeCodeInput
    ) {
      return;
    }

    if (
      normalizedKeyword === currentKeyword &&
      normalizedCollegeCode === currentCollegeCode
    ) {
      return;
    }

    updateUrl({
      keyword: normalizedKeyword,
      grade: currentGrade,
      collegeCode: normalizedCollegeCode,
    });
  }, [
    currentCollegeCode,
    currentGrade,
    currentKeyword,
    collegeCodeInput,
    debouncedCollegeCode,
    debouncedKeyword,
    keywordInput,
    updateUrl,
  ]);

  const hasActiveFilters = Boolean(
    keywordInput.trim() ||
      (canFilterCollegeCode ? collegeCodeInput.trim() : '') ||
      currentGrade
  );

  return (
    <div className="border-b p-4 sm:p-5">
      <div className="mb-4 flex items-center gap-2">
        <IconFilter className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-medium text-foreground">筛选条件</span>
        <Badge variant="secondary" className="ml-2 text-xs">
          共 {totalAll.toLocaleString('zh-CN')} 条
        </Badge>
        <Badge variant="outline" className="text-xs">
          筛选后 {filteredTotal.toLocaleString('zh-CN')} 条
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
            id="studentKeyword"
            value={keywordInput}
            onChange={event => setKeywordInput(event.target.value)}
            placeholder="搜索学号/姓名/学院/专业/班级"
            className="border-border/80 pl-9"
          />
        </div>

        <div className="w-full md:w-40">
          <Select
            value={currentGrade || '全部年级'}
            onValueChange={value => {
              const nextValue = value ?? '';
              const nextGrade = nextValue === '全部年级' ? '' : nextValue;
              updateUrl({
                keyword: currentKeyword,
                grade: nextGrade,
                collegeCode: currentCollegeCode,
              });
            }}
          >
            <SelectTrigger
              id="studentGrade"
              className="w-full border-border/80 px-3"
            >
              <SelectValue placeholder="全部年级" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="全部年级">全部年级</SelectItem>
              {gradeOptions.map(grade => (
                <SelectItem key={grade} value={grade}>
                  {grade}级
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {canFilterCollegeCode ? (
          <div className="w-full md:w-60">
            <Input
              id="studentCollegeCode"
              inputMode="numeric"
              maxLength={6}
              value={collegeCodeInput}
              onChange={event =>
                setCollegeCodeInput(sanitizeCollegeCodeInput(event.target.value))
              }
              placeholder="学院代码"
              className="border-border/80 px-3"
            />
          </div>
        ) : null}

        {hasActiveFilters ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            title="清除筛选"
            className="size-8 bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive"
            onClick={() => {
              setKeywordInput('');
              setCollegeCodeInput('');
              updateUrl({
                keyword: '',
                grade: '',
                collegeCode: '',
              });
            }}
          >
            <IconX className="h-4 w-4" />
          </Button>
        ) : null}
      </div>
    </div>
  );
}
