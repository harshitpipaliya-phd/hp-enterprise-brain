import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import StudentDetail from '../src/components/student/StudentDetail';
import { api } from '../src/api/student';

vi.mock('../src/api/student', () => ({
  api: { getStudent: vi.fn(), getAcademicRecords: vi.fn(), getFeeRecords: vi.fn() },
}));

const result = (page: number) => ({
  page, pageSize: 1, total: 2, dataset: 'results',
  data: [{ id: String(page), subject: 'Subject ' + page, percentage: 75 }],
});

const profile = {
  student: {
    studentName: 'Test Student', studentRef: '1', avgPercentage: 75,
    totalObtained: 150, totalMarks: 200, academicRecords: 2, feeRecords: 0,
  },
  relationship: { matched: false },
  academicRecords: result(1),
  feeRecords: { data: [], total: 0, page: 1, pageSize: 50 },
};

it('restores the first results page and clears old rows when switching tenants', async () => {
  vi.mocked(api.getStudent).mockResolvedValueOnce(profile as Awaited<ReturnType<typeof api.getStudent>>)
    .mockResolvedValueOnce({
      ...profile, academicRecords: { ...result(1), total: 0, data: [] },
    } as Awaited<ReturnType<typeof api.getStudent>>);
  vi.mocked(api.getAcademicRecords).mockResolvedValue(result(2) as Awaited<ReturnType<typeof api.getAcademicRecords>>);
  const view = (tenantId: string) => <StudentDetail tenantId={tenantId} studentId="1" onBack={vi.fn()} />;
  const { rerender } = render(view('first'));
  fireEvent.click(await screen.findByText('Next'));
  expect(await screen.findByText('Subject 2')).toBeTruthy();
  fireEvent.click(screen.getByText('Previous'));
  expect(await screen.findByText('Subject 1')).toBeTruthy();
  rerender(view('second'));
  expect(await screen.findByText(/Exam results available: 0 of 2/)).toBeTruthy();
  expect(screen.queryByText('Subject 1')).toBeNull();
  expect(screen.queryByText(/No exam result carries/)).toBeNull();
});
