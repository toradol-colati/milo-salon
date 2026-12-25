import { useMutation } from 'convex/react';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { AvailabilityPicker } from '@/components/availability-picker';
import { Button } from '@/components/button';
import { EmptyState, Notice, useFeedback } from '@/components/feedback';
import { Chip, ChipGroup, FormSkeleton } from '@/components/fields';
import { CalendarOffIcon, PhoneIcon } from '@/components/icons';
import { Screen, ScreenHeader, Section } from '@/components/screen';
import { useCallShop } from '@/components/shop-card';
import { AppText } from '@/components/text';
import { readBookingDraft, saveBookingDraft } from '@/lib/booking-draft';
import { useMe, usePublicQuery, useSessionQuery } from '@/lib/convex';
import { reportError, type Failure } from '@/lib/errors';
import { useBusy } from '@/lib/hooks';
import { useNow } from '@/lib/now';
import type { ShopWindow } from '@/lib/types';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { formatDateLong, formatDuration, formatPrice, formatTime } from '@shared/format';
import { dateKeyOf } from '@shared/time';

/**
 * Il cliente prenota. Si apre anche senza un account: si guardano gli orari
 * liberi e si sceglie, poi ci si registra e la scelta è ancora lì.
 */
export default function BookScreen() {
  const shop = usePublicQuery(api.booking.shop);
  const me = useMe();
  const callShop = useCallShop();
  const profile = useSessionQuery(api.customer.profile, me?.role === 'customer' ? {} : 'skip');
  const header = <ScreenHeader title="Prenota" leading="close" />;

  // Milo inserisce gli appuntamenti dall'agenda.
  if (me?.role === 'staff') return <Redirect href="/" />;
  if (shop === undefined) {
    return (
      <Screen header={header}>
        <FormSkeleton label="Preparo la prenotazione" />
      </Screen>
    );
  }
  if (!shop.open || profile?.mustCall) {
    return (
      <Screen header={header}>
        <EmptyState
          icon={CalendarOffIcon}
          title={shop.open ? 'Per prenotare chiama il negozio' : 'Le prenotazioni dall’app sono chiuse'}
          message="Per ora l’appuntamento si prende al telefono."
          action={
            shop.phone ? (
              <Button label="Chiama il negozio" icon={PhoneIcon} onPress={() => callShop(shop.phone)} />
            ) : undefined
          }
        />
      </Screen>
    );
  }
  return <BookForm shop={shop} role={me?.role ?? null} />;
}

function BookForm({ shop, role }: { shop: ShopWindow; role: 'customer' | 'new' | null }) {
  const params = useLocalSearchParams<{ service?: string }>();
  const now = useNow();
  const feedback = useFeedback();
  const callShop = useCallShop();
  const create = useMutation(api.booking.create);
  const [draft] = useState(readBookingDraft);

  const [serviceId, setServiceId] = useState<Id<'services'> | null>(() => {
    const wanted = params.service ?? draft?.serviceId;
    return shop.services.find((service) => service._id === wanted)?._id ?? null;
  });
  const [start, setStart] = useState<number | null>(draft?.start ?? null);
  const [saving, run] = useBusy();
  const [failure, setFailure] = useState<Failure | null>(null);
  useEffect(() => {
    if (role === 'customer') saveBookingDraft(null);
  }, [role]);
  const service = shop.services.find((candidate) => candidate._id === serviceId);

  const choose = (next: { serviceId?: Id<'services'>; start: number | null }) => {
    const chosen = next.serviceId ?? serviceId;
    if (next.serviceId) setServiceId(next.serviceId);
    setStart(next.start);
    setFailure(null);
    // Serve solo a chi deve ancora entrare: per ritrovare la scelta dopo.
    if (role !== 'customer' && chosen !== null) {
      saveBookingDraft({ serviceId: chosen, start: next.start });
    }
  };

  const confirm = () =>
    run(async () => {
      if (service === undefined || start === null) return;
      setFailure(null);
      if (role !== 'customer') {
        // La scelta resta da parte: al ritorno la schermata riparte da qui.
        router.push(role === 'new' ? '/complete-profile' : '/sign-up');
        return;
      }
      try {
        await create({ serviceId: service._id, start });
        router.dismissTo('/customer');
        feedback.toast(`Prenotato: ${formatDateLong(dateKeyOf(start)).toLowerCase()} alle ${formatTime(start)}`);
      } catch (error) {
        const refused = reportError(error);
        setFailure(refused);
        if (refused.code === 'OVERLAP') setStart(null);
      }
    });

  return (
    <Screen
      header={<ScreenHeader title="Prenota" leading="close" />}
      footer={
        <>
          {failure ? (
            <Notice
              tone="danger"
              actions={
                failure.code === 'CALL_SHOP' && shop.phone ? (
                  <Button
                    label="Chiama il negozio"
                    icon={PhoneIcon}
                    variant="dark"
                    size="compact"
                    onPress={() => callShop(shop.phone)}
                  />
                ) : undefined
              }>
              {failure.message}
            </Notice>
          ) : null}
          {service && start !== null ? (
            <AppText variant="small" style={{ textAlign: 'center' }} testID="book-summary">
              {service.name}, {formatDateLong(dateKeyOf(start)).toLowerCase()} alle {formatTime(start)}
              {service.priceCents === undefined ? '' : ` · ${formatPrice(service.priceCents)}`}
            </AppText>
          ) : null}
          <Button
            label={role === 'customer' ? 'Prenota' : 'Continua'}
            disabled={service === undefined || start === null}
            loading={saving}
            onPress={() => void confirm()}
            testID="book-confirm"
          />
        </>
      }>
      <Section title="Servizio">
        <ChipGroup>
          {shop.services.map((candidate) => (
            <Chip
              key={candidate._id}
              label={candidate.name}
              detail={[
                formatDuration(candidate.durationMinutes),
                ...(candidate.priceCents === undefined ? [] : [formatPrice(candidate.priceCents)]),
              ].join(' · ')}
              selected={candidate._id === serviceId}
              // Un altro servizio dura diversamente: gli orari liberi cambiano.
              onPress={() => choose({ serviceId: candidate._id, start: null })}
              testID={`book-service-${candidate.name}`}
            />
          ))}
        </ChipGroup>
      </Section>

      {service ? (
        <Section title="Giorno e ora">
          <AvailabilityPicker
            key={service._id}
            source={{ serviceId: service._id }}
            rules={shop}
            now={now}
            value={start}
            onChange={(next) => choose({ start: next })}
          />
        </Section>
      ) : (
        <AppText variant="small">Scegli un servizio per vedere gli orari liberi.</AppText>
      )}

      <AppText variant="small">
        {shop.cancellationNoticeMinutes > 0
          ? `Puoi spostare o disdire dall’app fino a ${formatDuration(shop.cancellationNoticeMinutes)} prima.`
          : 'Puoi spostare o disdire dall’app.'}
      </AppText>
    </Screen>
  );
}
