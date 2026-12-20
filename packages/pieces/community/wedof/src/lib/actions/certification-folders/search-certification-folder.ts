import { HttpMethod, QueryParams, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, DynamicPropsValue, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';
import dayjs from 'dayjs';

export const searchCertificationFolder = createAction({
    auth: wedofAuth,
    name: 'searchCertificationFolder',
    classification: 'SEARCH',
    displayName: 'Rechercher un ou plusieurs dossiers de certification',
    description: 'Liste les dossiers de certification correspondant aux critères choisis.',
    audience: 'both',
    aiMetadata: {
      description:
        'Search and list Wedof certification folders matching filters such as free-text query, folder/training state, period, funding type, SIRET, tags, CDC accrochage status, and survey status, with sorting, pagination, and JSON or CSV output. Pick this to discover folders or find a folder id; it is read-only and idempotent. Use the get-certification-folder action when you already have a single folder externalId.',
      idempotent: true,
    },
    props: {
        query: Property.ShortText({
            displayName: 'Recherche',
            description: 'Nom, prénom, e-mail, téléphone, tags, commentaire ou n° du dossier.',
            required: false
        }),
        period: wedofCommon.period,
        periodForm: Property.DynamicProperties({      
            auth: wedofAuth,
            displayName: 'Dates de la période',      
            required: true,      
            refreshers: ['period'],      
            props: async ({ period }) => {        
                const _period = period as unknown as string;        
                const props: DynamicPropsValue = {};        
                if (_period === 'custom') {          
                    props['since'] = Property.DateTime({            
                        displayName: 'Date de début',            
                        required: true,          
                    });          
                    props['until'] = Property.DateTime({            
                        displayName: 'Date de fin',            
                        required: true,          
                    });        
                } else if (          
                    ['next', 'future', 'tomorrow'].some((v) =>_period.toLowerCase().includes(v)          
                )) {          
                    props['filterOnStateDate'] = wedofCommon.filterOnStateDateFutureCf;
                        } else if (_period) {
                                    props['filterOnStateDate'] = wedofCommon.filterOnStateDateCf;
                                    }        
                                    return props;
                                },    
                            }),
        state: Property.StaticMultiSelectDropdown({
            displayName: 'État du dossier de certification',
            description: 'Ne garde que les dossiers dans ces états.',
            required: false,
            options: {
                options: [
                    { value: 'all', label: 'Tous' },
                    { value: 'toRegister', label: 'À inscrire' },
                    { value: 'refused', label: 'Refusé' },
                    { value: 'registered', label: 'Inscrit' },
                    { value: 'toTake', label: 'À passer' },
                    { value: 'toControl', label: 'À contrôler' },
                    { value: 'toRetake', label: 'À repasser' },
                    { value: 'failed', label: 'Échoué' },
                    { value: 'aborted', label: 'Abandonné' },
                    { value: 'success', label: 'Réussi' }
                ]
            }
        }),
        registrationFolderState: Property.StaticMultiSelectDropdown({
            displayName: 'État du dossier de formation',
            description: 'Ne garde que les dossiers de formation dans ces états.',
            required: false,
            advanced: true,
            options: {
                options: [
                    { value: 'notProcessed', label: 'Non traité' },
                    { value: 'validated', label: 'Validé' },
                    { value: 'waitingAcceptation', label: 'En attente d\'acceptation' },
                    { value: 'rejectedWithoutTitulaireSuite', label: 'Rejeté sans suite titulaire' },
                    { value: 'rejected', label: 'Rejeté' },
                    { value: 'rejectedWithoutCdcSuite', label: 'Rejeté sans suite CDC' },
                    { value: 'accepted', label: 'Accepté' },
                    { value: 'inTraining', label: 'En formation' },
                    { value: 'terminated', label: 'Terminé' },
                    { value: 'serviceDoneDeclared', label: 'Service déclaré fait' },
                    { value: 'serviceDoneValidated', label: 'Service validé fait' },
                    { value: 'canceledByAttendee', label: 'Annulé par le candidat' },
                    { value: 'canceledByAttendeeNotRealized', label: 'Annulé par candidat non réalisé' },
                    { value: 'canceledByOrganism', label: 'Annulé par l\'organisme' },
                    { value: 'refusedByAttendee', label: 'Refusé par le candidat' },
                    { value: 'refusedByOrganism', label: 'Refusé par l\'organisme' }
                ]
            }
        }),
        sort: Property.StaticDropdown({
            displayName: 'Critère de tri',
            required: false,
            width: 'half',
            options: {
                options: [
                    { value: 'stateLastUpdate', label: "Changement d'état" },
                    { value: 'id', label: 'ID interne' },
                    { value: 'successDate', label: 'Date de réussite' }
                ]
            }
        }),
        order: Property.StaticDropdown({
            displayName: 'Ordre de tri',
            required: false,
            width: 'half',
            options: {
                options: [
                    { value: 'asc', label: 'Croissant' },
                    { value: 'desc', label: 'Décroissant' }
                ]
            }
        }),
        cdcState: Property.StaticDropdown({
            displayName: 'État CDC',
            description: 'Ne garde que les dossiers à cet état d\'accrochage.',
            required: false,
            advanced: true,
            options: {
                options: [
                    { value: 'all', label: 'Tous' },
                    { value: 'notExported', label: 'Jamais accroché' },
                    { value: 'exported', label: "Envoyé et en attente de l'accusé" },
                    { value: 'processedOk', label: 'Accrochage réussi' },
                    { value: 'processedKo', label: 'Accrochage en erreur' }
                ]
            }
        }),
        cdcExcluded: Property.StaticDropdown({
            displayName: "Exclus de l'accrochage",
            description: "Ne garde que les dossiers exclus, ou non, de l'accrochage.",
            required: false,
            advanced: true,
            options: {
                options: [
                    { value: true, label: 'Oui' },
                    { value: false, label: 'Non' }
                ]
            }
        }),
        cdcCompliant: Property.StaticDropdown({
            displayName: 'Données apprenant complètes',
            description: "Données apprenant requises pour l'accrochage complètes, ou non.",
            required: false,
            advanced: true,
            options: {
                options: [
                    { value: true, label: 'Oui' },
                    { value: false, label: 'Non' }
                ]
            }
        }),
        cdcToExport: Property.StaticDropdown({
            displayName: 'Inclus dans les prochains accrochages',
            description: 'Inclus, ou non, dans les prochains accrochages.',
            required: false,
            advanced: true,
            options: {
                options: [
                    { value: true, label: 'Oui' },
                    { value: false, label: 'Non' }
                ]
            }
        }),
        certifInfo: Property.Array({
            displayName: 'N° certifInfo',
            description: 'Ne garde que les dossiers de ces certifications.',
            required: false
        }),
        dataProvider: Property.StaticMultiSelectDropdown({
            displayName: 'Type de financement',
            description: 'Ne garde que les dossiers de ces types de financement.',
            required: false,
            options: {
                options: [
                    { value: 'cpf', label: 'CPF' },
                    { value: 'individual', label: 'Individuel' },
                    { value: 'poleEmploi', label: 'France Travail' },
                    { value: 'company', label: 'Entreprise' },
                    { value: 'opco', label: 'OPCO' },
                    { value: 'opcoCfa', label: 'OPCO CFA' },
                    { value: 'kairosAif', label: 'Kairos AIF' },
                    { value: 'none', label: 'Aucun' }
                ]
            }
        }),
        siret: Property.Array({
            displayName: "SIRET de l'organisme",
            description: 'Ne garde que ces organismes. Saisissez all pour tous.',
            required: false,
            defaultValue:['all']
        }),
        tags: Property.Array({
            displayName: 'Tags',
            description: 'Ne garde que les dossiers portant ces tags.',
            required: false
        }),
        format: Property.StaticDropdown({
            displayName: 'Format de sortie',
            description: 'JSON par défaut. CSV renvoie le fichier en texte brut.',
            required: false,
            defaultValue: 'json',
            options: {
                options: [
                    { value: 'json', label: 'JSON' },
                    { value: 'csv', label: 'CSV' }
                ]
            }
        }),
        limit: Property.Number({
            displayName: 'Nombre de résultats',
            description: 'Maximum par page.',
            defaultValue: 100,
            required: false,
            width: 'half'
        }),
        page: Property.Number({
            displayName: 'N° de page',
            defaultValue: 1,
            required: false,
            width: 'half'
        }),
        cdcFile: Property.ShortText({
            displayName: 'Fichier CDC',
            description: 'Ne garde que les dossiers exportés dans ce fichier XML d\'accrochage.',
            required: false,
            advanced: true
        }),
        certificatePrintData: Property.StaticDropdown({
            displayName: 'Données d\'impression du certificat',
            description: "Parchemin en cours d'impression ou imprimé.",
            required: false,
            advanced: true,
            options: {
                options: [
                    { value: true, label: 'Oui' },
                    { value: false, label: 'Non' }
                ]
            }
        }),
        columnId: Property.ShortText({
            displayName: 'ID de colonne',
            description: 'Identifiant pour affichage personnalisé.',
            required: false,
            advanced: true
        }),
        registrationFolderCompletionRate: Property.StaticDropdown({
            displayName: "Taux d'assiduité",
            description: "Ne garde que les dossiers dans cette tranche d'assiduité.",
            required: false,
            advanced: true,
            options: {
                options: [
                    { value: '>80', label: 'Supérieur à 80%' },
                    { value: '<80', label: 'Inférieur à 80%' }
                ]
            }
        }),
        skillSets: Property.ShortText({
            displayName: 'Blocs de compétences',
            description: 'Ne garde que les dossiers de ces blocs de compétences RNCP.',
            required: false,
            advanced: true
        }),
        survey: Property.StaticDropdown({
            displayName: "Questionnaire de suivi d'insertion professionnelle",
            description: "Ne garde que les dossiers selon l'état de leur questionnaire.",
            required: false,
            advanced: true,
            options: {
                options: [
                    { label: 'Début de cursus - questionnaire accessible (enquête créée)', value: 'initialExperienceStartDate',},
                    { label: '6 mois - questionnaire accessible', value: 'sixMonthExperienceStartDate',},          
                    { label: 'Au moins un an - questionnaire accessible', value: 'longTermExperienceStartDate',},          
                    { label: 'Début de cursus - questionnaire répondu', value: 'initialExperienceAnsweredDate',},          
                    { label: '6 mois - questionnaire répondu', value: 'sixMonthExperienceAnsweredDate',},          
                    { label: 'Au moins un an - questionnaire répondu', value: 'longTermExperienceAnsweredDate',},
                ]
            }
        }),
        metadata: Property.Array({
            displayName: 'Données personnalisées',
            description: 'Paires clé - valeur, réservées au certificateur.',
            required: false,
        }),
        messageState: Property.StaticDropdown({
            displayName: 'État du message',
            description: 'Ne garde que les dossiers à cet état d\'envoi de message.',
            required: false,
            advanced: true,
            options: {
                options: [
                    { value: 'sent', label: 'Message envoyé' },
                    { value: 'notSent', label: 'Message non envoyé' },
                    { value: 'notSentUnauthorized', label: 'Message non envoyé (non autorisé)' },
                    { value: 'notSentEnforcedConditions', label: 'Message non envoyé (conditions renforcées)' },
                    { value: 'failed', label: "Échec de l'envoi" },
                    { value: 'scheduled', label: 'Envoi programmé' }
                ]
            }
        }),
        messageTemplate: Property.ShortText({
            displayName: 'Modèle de message',
            description: "Ne garde que les dossiers ayant reçu un message de ce modèle.",
            required: false,
            advanced: true
        })
    },
    propertyGroups: [
        { key: 'search', display: 'section', label: 'Recherche', icon: 'filter', props: ['query', 'state', 'dataProvider', 'certifInfo', 'siret', 'tags', 'metadata'] },
        { key: 'period', display: 'section', label: 'Dates', icon: 'calendar', props: ['period', 'periodForm'] },
        { key: 'results', display: 'section', label: 'Tri et résultats', icon: 'sliders', props: ['sort', 'order', 'limit', 'page', 'format'] },
    ],
    async run(context) {
        const props = context.propsValue;
        const params = {
            query: props.query ?? null,
            limit: props.limit ?? null,
            page: props.page ?? null,
            period: props.period ?? null,
            state: props.state && props.state.length > 0 ? props.state.join(',') : null,
            registrationFolderState: props.registrationFolderState && props.registrationFolderState.length > 0 ? props.registrationFolderState.join(',') : null,
            sort: props.sort ?? null,
            order: props.order ?? null,
            cdcState: props.cdcState ?? null,
            cdcExcluded: props.cdcExcluded ?? null,
            cdcCompliant: props.cdcCompliant ?? null,
            cdcToExport: props.cdcToExport ?? null,
            certifInfo: props.certifInfo && props.certifInfo.length > 0 ? props.certifInfo.join(',') : null,
            dataProvider: props.dataProvider && props.dataProvider.length > 0 ? props.dataProvider.join(',') : null,
            siret: props.siret && props.siret.length > 0 ? props.siret.join(',') : null,
            tags: props.tags && props.tags.length > 0 ? props.tags.join(',') : null,
            format: props.format ?? null,
            since: props.periodForm?.['since']
                ? dayjs(props.periodForm['since'])
                    .startOf('day')
                    .format('YYYY-MM-DDTHH:mm:ssZ')
                : null,
            until: props.periodForm?.['until']
                ? dayjs(props.periodForm['until'])
                    .endOf('day')
                    .format('YYYY-MM-DDTHH:mm:ssZ')
                : null,
            filterOnStateDate: props.periodForm?.['filterOnStateDate'] ?? null,
            cdcFile: props.cdcFile ?? null,
            certificatePrintData: props.certificatePrintData ?? null,
            columnId: props.columnId ?? null,
            registrationFolderCompletionRate: props.registrationFolderCompletionRate ?? null,
            skillSets: props.skillSets ?? null,
            survey: props.survey ?? null,
            metadata: context.propsValue.metadata ?? [],
            messageState: props.messageState ?? null,
            messageTemplate: props.messageTemplate ?? null,
        };
        
        const queryParams: QueryParams = {};
        Object.keys(params).forEach((value) => {
            const key = value as keyof typeof params;
            if (params[key] != null && params[key] != undefined) {
                queryParams[value] = params[key] as string;
            }
        });
        
        return (
            await httpClient.sendRequest({
                method: HttpMethod.GET,
                queryParams: queryParams,
                url: wedofCommon.baseUrl + '/certificationFolders',
                headers: {
                     'Content-Type': 'application/json',
                     'X-Api-Key': context.auth.secret_text,
                },
            })
        ).body;
    }
});
