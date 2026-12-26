-- ============================================================================
-- v6.40.0 — مسودة إصلاح دالة حماية تحديث العروض (بانتظار «معتمد نفّذ»)
-- لم تُنفَّذ. السبب: الاختبار الحي أثبت أن guard_user_promotion_update
-- يعيد new دائماً لأن الدالة security definer و current_user فيها = مالك الدالة
-- (postgres)، فيمر شرط current_user in ('service_role','postgres') لكل المستخدمين.
-- النتيجة: المستخدم العادي استطاع تعديل admin_note وrejection_reason (HTTP 200).
-- الإصلاح المقترح: الاعتماد على auth.role() فقط لاستثناء service_role، بلا current_user.
-- ============================================================================

create or replace function public.guard_user_promotion_update()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- service_role (automation/workers) عبر PostgREST يحمل auth.role() = 'service_role'.
  -- لا نستخدم current_user هنا: داخل security definer يساوي مالك الدالة دائماً.
  if public.is_admin() or auth.role() = 'service_role' then return new; end if;
  if new.user_id is distinct from old.user_id
     or new.listing_id is distinct from old.listing_id
     or new.reviewed_by is distinct from old.reviewed_by
     or new.reviewed_at is distinct from old.reviewed_at
     or new.published_at is distinct from old.published_at
     or new.expires_at is distinct from old.expires_at
     or new.created_at is distinct from old.created_at
     or new.rejection_reason is distinct from old.rejection_reason
     or new.admin_note is distinct from old.admin_note then
    raise exception 'حقول غير قابلة للتعديل من المستخدم';
  end if;
  if old.status not in ('pending_review','needs_edit') then
    raise exception 'لا يمكن تعديل عرض خارج حالتي الانتظار أو التعديل';
  end if;
  if new.status is distinct from old.status and not (old.status = 'needs_edit' and new.status = 'pending_review') then
    raise exception 'المستخدم لا يغير الحالة إلا من needs_edit إلى pending_review';
  end if;
  return new;
end;
$$;
