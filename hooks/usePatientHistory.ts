'use client';

import { useState, useEffect, useCallback } from 'react';
import { PatientHistoryResponse } from '@/types/api';

export function usePatientHistory(patientId: string) {
  const [data, setData] = useState<PatientHistoryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchHistory = useCallback(async (showSpinner = true) => {
    if (!patientId) return;
    if (showSpinner) setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/patients/${patientId}`);
      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || 'Failed to fetch patient history');
      }
      const json = await res.json();
      setData(json);
    } catch (err: any) {
      setError(err.message);
    } finally {
      if (showSpinner) setIsLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    fetchHistory(true);
  }, [fetchHistory]);

  return { 
    patient: data?.patient, 
    encounters: data?.encounters || [], 
    bills: (data as any)?.bills || [],
    isLoading, 
    error,
    refetch: () => fetchHistory(false),
  };
}
