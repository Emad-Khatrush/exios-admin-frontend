import React from 'react'
import { Link } from 'react-router-dom';
import { ExternalLink, Phone } from 'lucide-react';
import { getInitials } from './wrapper-util';

type Props = {
  firstName?: string
  lastName?: string
  phoneNumber: string | number
  customerId: string
  // The customer's _id: the code opens their profile
  userId?: string
}

const DebtorInfo = (props: Props) => {
  const { firstName, lastName, phoneNumber, customerId, userId } = props;

  return (
    <div className="debtor-head">
      <div className="debtor-avatar" aria-hidden="true">{getInitials(firstName, lastName)}</div>

      <div className="debtor-name">
        <strong>{`${firstName || ''} ${lastName || ''}`.trim() || 'Unknown customer'}</strong>
        {phoneNumber &&
          <a href={`tel:${phoneNumber}`}>
            <Phone size={12} strokeWidth={2} />
            {phoneNumber}
          </a>
        }
      </div>

      {customerId && (userId
        ? <Link className="debtor-code" to={`/user/${userId}`} title="Open customer profile" aria-label={`${customerId} — open customer profile`}>
            {customerId}
            <ExternalLink size={13} strokeWidth={2} />
          </Link>
        : <span className="debtor-code">{customerId}</span>
      )}
    </div>
  )
}

export default DebtorInfo;
