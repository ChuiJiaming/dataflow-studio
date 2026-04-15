import { redirect } from 'next/navigation';
import Link from 'next/link';
import {
  IconChevronLeft,
  IconChevronRight,
  IconUsers,
} from '@tabler/icons-react';

import { Badge } from '@/components/ui/badge';
import {
  isEmptyCollegeScope,
  resolveScopedCollegeCodes,
  resolveViewerAccessScope,
} from '@/lib/access-scope';
import { getViewerFromServer } from '@/lib/authz';
import { prisma } from '@/lib/prisma';
import { StudentsFilters } from './students-filters';

type RawSearchParams = Record<string, string | string[] | undefined>;

const PAGE_SIZE = 15;
const PAGINATION_WINDOW = 5;

function firstParam(params: RawSearchParams, key: string) {
  const value = params[key];
  if (Array.isArray(value)) {
    return value[0] ?? '';
  }
  return value ?? '';
}

function normalizePage(raw: string) {
  const page = Number.parseInt(raw, 10);
  if (!Number.isFinite(page) || page < 1) {
    return 1;
  }
  return page;
}

function sanitizeCollegeCodeInput(rawValue: string) {
  return rawValue.replace(/\D/g, '').slice(0, 6);
}

function normalizeGrade(rawValue: string) {
  const value = rawValue.trim();
  if (!value || value === 'all' || value === '全部' || value === '全部年级') {
    return '';
  }
  return value.slice(0, 16);
}

function buildStudentsHref(input: {
  page: number;
  keyword: string;
  grade: string;
  collegeCode: string;
}) {
  const params = new URLSearchParams();
  params.set('page', String(input.page));

  if (input.keyword) {
    params.set('keyword', input.keyword);
  }
  if (input.grade) {
    params.set('grade', input.grade);
  }
  if (input.collegeCode) {
    params.set('collegeCode', input.collegeCode);
  }

  return `/dashboard/students?${params.toString()}`;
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

export default async function DashboardStudentsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const viewer = await getViewerFromServer();
  if (!viewer) {
    redirect('/login');
  }
  const scope = resolveViewerAccessScope(viewer);

  const params = await searchParams;

  const keyword = firstParam(params, 'keyword').trim().slice(0, 64);
  const grade = normalizeGrade(firstParam(params, 'grade'));
  const requestedCollegeCode = sanitizeCollegeCodeInput(
    firstParam(params, 'collegeCode').trim()
  );
  const collegeCode = scope.isCollegeRestricted ? '' : requestedCollegeCode;
  const page = normalizePage(firstParam(params, 'page'));
  const scopedCollegeCodes = resolveScopedCollegeCodes({
    scope,
    requestedCollegeCode: scope.isCollegeRestricted
      ? undefined
      : requestedCollegeCode || undefined,
  });
  const hasNoVisibleCollegeScope =
    scope.isCollegeRestricted && isEmptyCollegeScope(scope);

  const where = {
    grade: grade || undefined,
    collegeCode: scope.isCollegeRestricted
      ? {
          in: scopedCollegeCodes ?? scope.collegeCodes,
        }
      : requestedCollegeCode
        ? {
            startsWith: requestedCollegeCode,
            mode: 'insensitive' as const,
          }
        : undefined,
    OR: keyword
      ? [
          {
            studentNo: {
              contains: keyword,
              mode: 'insensitive' as const,
            },
          },
          {
            name: {
              contains: keyword,
              mode: 'insensitive' as const,
            },
          },
          {
            collegeName: {
              contains: keyword,
              mode: 'insensitive' as const,
            },
          },
          {
            majorName: {
              contains: keyword,
              mode: 'insensitive' as const,
            },
          },
          {
            className: {
              contains: keyword,
              mode: 'insensitive' as const,
            },
          },
          {
            collegeCode: {
              contains: keyword,
              mode: 'insensitive' as const,
            },
          },
        ]
      : undefined,
  };

  let total = 0;
  let totalAll = 0;
  let gradeRows: Array<{ grade: string }> = [];
  let items: Array<{
    studentNo: string;
    name: string;
    collegeCode: string;
    collegeName: string;
    majorName: string;
    grade: string;
    className: string;
  }> = [];

  if (!hasNoVisibleCollegeScope) {
    [total, totalAll, gradeRows] = await prisma.$transaction([
      prisma.student.count({ where }),
      prisma.student.count({
        where: scope.isCollegeRestricted
          ? {
              collegeCode: {
                in: scope.collegeCodes,
              },
            }
          : undefined,
      }),
      prisma.student.findMany({
        distinct: ['grade'],
        where: scope.isCollegeRestricted
          ? {
              collegeCode: {
                in: scope.collegeCodes,
              },
            }
          : undefined,
        select: {
          grade: true,
        },
        orderBy: {
          grade: 'desc',
        },
      }),
    ]);
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  if (!hasNoVisibleCollegeScope) {
    items = await prisma.student.findMany({
      where,
      select: {
        studentNo: true,
        name: true,
        collegeCode: true,
        collegeName: true,
        majorName: true,
        grade: true,
        className: true,
      },
      orderBy: [{ studentNo: 'asc' }],
      skip: (currentPage - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    });
  }

  const gradeOptions = [
    ...new Set(gradeRows.map(item => item.grade).filter(Boolean)),
  ].sort((left, right) =>
    right.localeCompare(left, 'zh-Hans-CN', { numeric: true })
  );

  const prevHref = buildStudentsHref({
    page: Math.max(1, currentPage - 1),
    keyword,
    grade,
    collegeCode,
  });
  const nextHref = buildStudentsHref({
    page: Math.min(totalPages, currentPage + 1),
    keyword,
    grade,
    collegeCode,
  });
  const pageNumbers = buildPaginationPages(currentPage, totalPages);
  const paginationLinkClass =
    'inline-flex h-7 items-center justify-center gap-1 rounded-[min(var(--radius-md),12px)] border border-border bg-background px-2.5 text-[0.8rem] font-medium text-foreground transition hover:bg-muted';
  const disabledPaginationLinkClass = 'pointer-events-none opacity-50';
  const pageNumberLinkClass =
    'inline-flex size-7 items-center justify-center rounded-md text-sm font-medium transition';

  return (
    <div className="min-h-[calc(100svh-var(--header-height)-var(--spacing)*4)] bg-muted/30">
      <div className="mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="rounded-xl border bg-card shadow-sm">
          <StudentsFilters
            gradeOptions={gradeOptions}
            totalAll={totalAll}
            filteredTotal={total}
            canFilterCollegeCode={!scope.isCollegeRestricted}
          />

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/40">
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    学号
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    姓名
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    学院
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    专业
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    年级
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    班级
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map(student => (
                  <tr
                    className="transition-colors hover:bg-muted/50"
                    key={student.studentNo}
                  >
                    <td className="whitespace-nowrap px-4 py-2.5 text-sm font-mono text-foreground">
                      {student.studentNo}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-sm font-medium text-foreground">
                      {student.name}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-foreground">
                      <div className="flex items-center gap-2">
                        <span>{student.collegeName}</span>
                        <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-mono text-muted-foreground">
                          {student.collegeCode}
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-foreground">
                      {student.majorName}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-xs">
                      <Badge variant="outline" className="font-mono">
                        {student.grade}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-xs text-muted-foreground">
                      {student.className}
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
                            暂无学生数据
                          </p>
                          <p className="text-sm text-muted-foreground">
                            尝试调整筛选条件或清除筛选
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
              <span className="font-medium text-foreground">{PAGE_SIZE}</span>
              <span>条，第</span>
              <span className="font-medium text-foreground">{currentPage}</span>
              <span>页，共</span>
              <span className="font-medium text-foreground">{total}</span>
              <span>条</span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                aria-disabled={currentPage <= 1}
                className={`${paginationLinkClass} ${currentPage <= 1 ? disabledPaginationLinkClass : ''}`}
                href={prevHref}
              >
                <IconChevronLeft className="h-4 w-4" />
                上一页
              </Link>
              <div className="flex items-center gap-1">
                {pageNumbers.map(pageNumber => {
                  const href = buildStudentsHref({
                    page: pageNumber,
                    keyword,
                    grade,
                    collegeCode,
                  });
                  const isActive = pageNumber === currentPage;

                  return (
                    <Link
                      aria-current={isActive ? 'page' : undefined}
                      className={`${pageNumberLinkClass} ${isActive ? 'bg-primary text-primary-foreground hover:bg-primary/90' : 'hover:bg-muted'}`}
                      href={href}
                      key={pageNumber}
                    >
                      {pageNumber}
                    </Link>
                  );
                })}
              </div>
              <Link
                aria-disabled={currentPage >= totalPages}
                className={`${paginationLinkClass} ${currentPage >= totalPages ? disabledPaginationLinkClass : ''}`}
                href={nextHref}
              >
                下一页
                <IconChevronRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
